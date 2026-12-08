# Deploying hyped.video

Web deploys itself from Cloudflare on every merge to `main` (Workers Builds, below). Render's container image is
pushed from a laptop with Docker, before merging anything that changes it. The database is always updated by hand,
first. Deploys stay on Cloudflare (Syed, 7 Dec: not GitHub Actions). Written 5 Dec 2026, for the first deploy since early
November (PRs #16 to #30); Workers Builds added 7 Dec.

## Auto-deploy of web (Cloudflare Workers Builds)

Workers & Pages → `hyped-web` → Settings → Build → Connect → GitHub, repository `SyedImtiyaz-1/Hyped.Video` (the repo's
owner approves Cloudflare's GitHub app once). Settings:

- Production branch `main`; builds for other branches off (they would deploy too).
- Root directory `/`. Build command `npm ci`. Deploy command `npm run deploy:web`.
- Build variable `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = the live `pk_live_…` (public; no secret is needed: the Worker
  keeps its own). `deploy-web.mjs` takes `NEXT_PUBLIC_*` build variables as it takes `web/.env.production.local`, and
  deploys nothing without the live key.
- Build watch paths: include `web/*`, `packages/core/*`, `scripts/deploy-web.mjs`, `package.json`,
  `package-lock.json`, so a change to render or docs alone doesn't redeploy web.

Rules that come with it:

- **Render first.** A PR that changes `render/`, `runner/` or `packages/core/` merges only after render is deployed
  (section 2), since a merge deploys web at once and web calls render's methods.
- **Schema first.** A PR that changes `packages/core/prisma/schema.prisma` merges only after section 1.
- **A broken deploy:** Workers & Pages → `hyped-web` → Deployments → the version before → Rollback. Then fix and merge.
- What's live: `/admin` (Skills, for ADMIN_USER_IDS) shows "Live: <commit> <title> · <time> · Auto | Manual" from the
  `DEPLOY_*` vars `deploy-web.mjs` sets: Auto is Cloudflare's build on a merge, Manual is `npm run deploy:web` by hand.
- Builds and their logs: `hyped-web` → Deployments (Build history). 6,000 build minutes a month come with Workers Paid;
  a web build takes minutes.

Render's Worker code could deploy the same way once `render/wrangler.jsonc` names a pushed image
(`registry.cloudflare.com/<account>/<image>@sha256:…`) instead of the Dockerfile, which Workers Builds can't build;
the image itself is still pushed from a laptop when `runner/` changes (only its changed layers go up). Not done yet.

## Before you start

- **Workers Paid on the Cloudflare account.** `hyped-render` makes every video in a Cloudflare Container, and Containers
  only run on Workers Paid (Compute → Containers says "Enable Containers" while the account is on Workers Free). On
  Free, render can't deploy, and every job fails with `ContainerUnavailableError: there is no container instance`
  (production has failed this way since 2 Nov; the last video that worked was on 5 Oct).
- **wrangler signed in to the Hyped account only** (`npx wrangler login`, tick only the account that holds `hyped-web`
  and `hyped-render`; `npx wrangler whoami` shows it). The same account holds Memoagent: deploy only the two Hyped Workers.
- **Docker running** (render's container image is built locally).
- **`main` up to date** (`git checkout main && git pull`).
- **The live Clerk publishable key** in `web/.env.production.local` (git-ignored) as
  `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_…`. It's public: every page of hyped.video carries it. The secret key isn't
  needed: the web Worker keeps the live `CLERK_SECRET_KEY` it has. `deploy-web.mjs` refuses to put the development keys
  on hyped.video.
- **Note the live versions**, to go back to: `npx wrangler deployments status --name hyped-web` and `--name hyped-render`.
  On 5 Dec: web `d3aa0fd5-f952-453f-b400-5e051f8df2df` (2 Nov), render `ab3ffeee-e4a4-48b7-a4b5-7a3dac15d9fc` (29 Oct).

## 1. The database (before render: both Workers read the new columns)

1. Neon → project hyped → Branches → Create branch from `production`, named `backup-<date>`.
2. Neon → SQL Editor, branch `production`, database `neondb`: run the SQL that adds what the schema has gained. It must
   only add (new columns with defaults, new tables) and be safe to run twice; test it first on a copy of the live
   schema (`prisma migrate diff` from the live schema to `packages/core/prisma/schema.prisma`, then `IF NOT EXISTS`).
   The old site ignores new columns and tables, so this step breaks nothing.
3. Undo: the backup branch (Neon can restore `production` from it).

## 2. Render

```
npm run deploy:render
```

Builds the runner, builds the container image with Docker, deploys `hyped-render`. If it fails, stop: the web is
unchanged and keeps working with the render version already there.
Undo: `npx wrangler rollback <version-id> --name hyped-render` (the version noted above).

## 3. Web by hand (after render: the web Worker binds to render's workflow and calls its new methods)

Only when Workers Builds can't (it deploys every merge to `main` by itself).

```
npm run deploy:web
```

It should print "Clerk production: using the live publishable key; the Worker keeps the live secret key it already
has". Undo: `npx wrangler rollback <version-id> --name hyped-web`.

## 4. Check hyped.video at once

- Home page loads; Log in and Sign up show Clerk's form, and signing in works.
- Dashboard, Projects, a project opens in the editor; Settings tabs.
- Ask AI answers in the editor.
- A video from a website, and a reel from a clip, reach "done" (they take minutes).
- Buy credits opens Dodo's checkout (don't pay).
- `/admin` opens for an admin.

Anything broken that a quick fix can't solve: roll web back first, then render.

## Known gaps on 5 Dec

- `DODO_PRODUCT_REELS` isn't set on `hyped-web`, so the reel pack can't be bought.
- No `EPIDEMIC_API_KEY` on `hyped-web`: the music library stays off (the developer account has no commercial licence).
- No `PEXELS_API_KEY` on `hyped-render`: stock B-roll comes from Pixabay.
