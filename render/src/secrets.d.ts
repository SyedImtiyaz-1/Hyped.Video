// Secrets aren't in wrangler.jsonc, so `wrangler types` can't see them. Set with `npx wrangler secret put <NAME>`.
// Each quality tier needs its engine's key (STANDARD_ENGINE, STUDIO_ENGINE): a tier without one fails with a 401, refunded.
// Typed `string`, not optional, to match what `wrangler types` generates from .dev.vars.
interface Env {
  ANTHROPIC_API_KEY: string;
  OPENAI_API_KEY: string;
  /** JWK that decrypts customers' private-repo tokens. Set by `npm run repo-keys -- --production`. */
  REPO_TOKEN_PRIVATE_KEY: string;
  /** Local development only (render/.dev.vars): lets `next dev` start renders. Never set in production. */
  DEV_START_TOKEN: string;
  /** Stock B-roll in reels: a Pexels key (`npm run pexels-key`) or a Pixabay key (`npm run pixabay-key`). Without either, reels have no B-roll. */
  PEXELS_API_KEY?: string;
  PIXABAY_API_KEY?: string;
  /** What this deploy is (scripts/deploy-render.mjs passes them as vars): the commit, the fingerprint of render's files
   * (scripts/render-source.mjs), and when. Empty before 8 Dec 2026. */
  DEPLOY_COMMIT?: string;
  DEPLOY_SOURCE?: string;
  DEPLOY_AT?: string;
}
declare namespace Cloudflare {
  interface Env {
    ANTHROPIC_API_KEY: string;
    OPENAI_API_KEY: string;
    REPO_TOKEN_PRIVATE_KEY: string;
    DEV_START_TOKEN: string;
    PEXELS_API_KEY?: string;
    PIXABAY_API_KEY?: string;
    DEPLOY_COMMIT?: string;
    DEPLOY_SOURCE?: string;
    DEPLOY_AT?: string;
  }
}
