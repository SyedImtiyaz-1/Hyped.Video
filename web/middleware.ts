import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { BRAND } from "@/lib/brand";

// /api/local: local development's routes (captions and Ask AI on a clip from this computer), which spend the root .env's
// OpenAI key; signed-in people only, as the routes they stand in for.
const isGuarded = createRouteMatcher(["/dashboard(.*)", "/admin(.*)", "/api/jobs(.*)", "/api/checkout(.*)", "/api/billing(.*)", "/api/repo-token(.*)", "/api/search(.*)", "/api/reels(.*)", "/api/projects(.*)", "/api/agent(.*)", "/api/local(.*)", "/api/clipper(.*)", "/api/music(.*)", "/api/admin(.*)"]);
// An upload's parts and finish carry its own ticket (lib/upload-ticket.ts) instead: a slow part outlives the session token.
const isUploadPart = createRouteMatcher(["/api/reels/uploads/part", "/api/reels/uploads/complete"]);
const isProtected = (req: NextRequest) => isGuarded(req) && !isUploadPart(req);

// Demo mode (development only) skips auth entirely; see lib/demo.ts.
const demo = process.env.DEMO_MODE === "true" && process.env.NODE_ENV !== "production";

// Someone starting their first video is almost always new: sign-up, not sign-in, then back to the same page. That's the
// quick start, and the reel form when it opens with a clip picked on the homepage (?pending).
const isStart = createRouteMatcher(["/dashboard/start(.*)"]);
const isPendingClip = (req: NextRequest) => req.nextUrl.pathname === "/dashboard/reels" && req.nextUrl.searchParams.has("pending");

const clerk = clerkMiddleware(async (auth, req) => {
  if ((isStart(req) || isPendingClip(req)) && !(await auth()).userId) {
    const signUp = new URL("/sign-up", req.url);
    signUp.searchParams.set("redirect_url", req.url);
    return NextResponse.redirect(signUp);
  }
  if (isProtected(req)) await auth.protect();
}, { signInUrl: "/sign-in", signUpUrl: "/sign-up" }); // our own pages (auth-shell.tsx), never Clerk's hosted ones

// www.hyped.video → hyped.video, keeping the path and query; before Clerk, so sign-in only ever happens on one host.
function toApex(req: NextRequest) {
  if (req.headers.get("host") !== `www.${BRAND.domain}`) return;
  const { pathname, search } = new URL(req.url);
  return NextResponse.redirect(new URL(pathname + search, BRAND.url), 308);
}

// The workers.dev address stays up as a fallback for the custom domain, but out of search results: one site, one address.
async function handle(req: NextRequest, event: NextFetchEvent) {
  const apex = toApex(req);
  if (apex) return apex;
  const res = await clerk(req, event);
  if (!req.headers.get("host")?.endsWith(".workers.dev")) return res;
  const out = res ?? NextResponse.next();
  out.headers.set("X-Robots-Tag", "noindex");
  return out;
}

export default demo ? () => NextResponse.next() : handle;

export const config = {
  matcher: ["/((?!_next|.*\\.(?:css|js|png|jpg|svg|ico|mp4|woff2?)).*)", "/(api|trpc)(.*)", "/__clerk/:path*"],
};
