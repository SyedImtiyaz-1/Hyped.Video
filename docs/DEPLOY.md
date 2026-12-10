# Deploying hyped.video

Web and render deploy themselves from Cloudflare on a merge to `main` (Workers Builds, below); render goes first.
Only two things stay by hand: the runner's container image (pushed from a computer with Docker when `runner/`
changes) and the database (updated first). Deploys stay on Cloudflare (Syed, 7 Dec: not GitHub Actions). Written 5 Dec
2026 for the first deploy since early November (PRs #16 to #30); Workers Builds added 7–8 Dec.

## Auto-deploy (Cloudflare Workers Builds)

Each Worker: Workers & Pages → the Worker → Settings → Builds → Git repository → Connect → GitHub account
`SyedImtiyaz-1` (not MemoAgent), repository `Hyped.Video`. Then:

| | `hyped-web` | `hyped-render` |
|---|---|---|
| Production branch | `main` | `main` |
| Preview builds | off | off |
| Build command | `npm ci` | `npm ci` |
| Deploy command | `npm run deploy:web` | `npm run deploy:render` |
| Path | `/` | `/` |
| Build variables | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = the live `pk_live_…` (public) | none |
| Build watch paths | none (every merge) | `render/**`, `runner/**`, `packages/core/**`, `package.json`, `package-lock.json`, `scripts/deploy-render.mjs`, `scripts/render-source.mjs` (as `RENDER_PATHS`; one per chip, no `*`) |
| Build caching | on | on |

How the two keep their order:

- `scripts/render-source.mjs` fingerprints render's files (git's hashes of `RENDER_PATHS`). Render's deploy records it,
  with the commit, as `DEPLOY_SOURCE`/`DEPLOY_COMMIT`, served at `https://media.hyped.video/version`.
- Web's build computes the same fingerprint from its checkout. Equal: render already runs that code, web deploys at
  once. Different (the merge changed render): web waits, up to 14 minutes, for render's build to deploy it, and deploys
  nothing if it doesn't come (both keep their versions). Build variable `SKIP_RENDER_WAIT=1` on `hyped-web` skips the
  wait in an emergency.
- A merge that doesn't touch render's files doesn't redeploy render, so videos being made aren't disturbed.
- Secrets aren't in builds: each Worker keeps its own (`npm run secrets`). `deploy-web.mjs` takes `NEXT_PUBLIC_*` build
  variables as it takes `web/.env.production.local`, and deploys nothing without the live Clerk key.

When `runner/` changes (what's inside the container):

```
npm run image:runner      # on a computer with Docker (Windows: inside WSL, with Docker Desktop's WSL integration on)
```

It builds the runner, builds and pushes its image (only the changed layers go up) and writes the new
`registry.cloudflare.com/…/hyped-render-videosandbox@sha256:…` into `render/wrangler.jsonc`. Commit that file in the
same PR: merging deploys render with the new image. A PR that changes `runner/` without it deploys the old image.

Failed builds: Cloudflare publishes each build's events to the queue `hyped-builds` (an event subscription per Worker);
render reads it and emails `ALERT_EMAIL` when a build fails or is canceled (`render/src/build-alerts.ts`). Set up once:

```
npx wrangler queues create hyped-builds
npx wrangler queues subscription create hyped-builds --source workersBuilds.worker --worker-name hyped-web --events build.failed,build.canceled
npx wrangler queues subscription create hyped-builds --source workersBuilds.worker --worker-name hyped-render --events build.failed,build.canceled
```

Rules that come with it:

- **Schema first.** A PR that changes `packages/core/prisma/schema.prisma` merges only after section 1.
- **Runner image in the PR.** A PR that changes `runner/` carries the `render/wrangler.jsonc` from `npm run image:runner`.
- **A broken deploy:** Workers & Pages → the Worker → Deployments → the version before → Rollback. Then fix and merge.
- What's live: `/admin` (Skills, for ADMIN_USER_IDS) shows "Live: <commit> <title> · <time> · Auto | Manual" from the
  `DEPLOY_*` vars `deploy-web.mjs` sets: Auto is Cloudflare's build on a merge, Manual is `npm run deploy:web` by hand.
  Render's is at `https://media.hyped.video/version`.
- Builds and their logs: the Worker → Deployments (Build history). 6,000 build minutes a month come with Workers Paid;
  a web build takes about 3 minutes, render's about 2.

## Before you start

- **Workers Paid on the Cloudflare account.** `hyped-render` makes every video in a Cloudflare Container, and Containers
  only run on Workers Paid (Compute → Containers says "Enable Containers" while the account is on Workers Free). On
  Free, render can't deploy, and every job fails with `ContainerUnavailableError: there is no container instance`
  (production has failed this way since 2 Nov; the last video that worked was on 5 Oct).
- **wrangler signed in to the Hyped account only** (`npx wrangler login`, tick only the account that holds `hyped-web`
  and `hyped-render`; `npx wrangler whoami` shows it). The same account holds Memoagent: deploy only the two Hyped Workers.
- **Docker running**, only for `npm run image:runner`.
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

## 2. Render by hand (only when Workers Builds can't)

```
npm run deploy:render
```

Deploys `hyped-render` with the image `render/wrangler.jsonc` names (no Docker), from committed files only. If it
fails, stop: the web is unchanged and keeps working with the render version already there.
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
