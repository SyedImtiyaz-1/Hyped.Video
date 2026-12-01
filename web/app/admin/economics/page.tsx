import { PACKS, REEL_PACKS, unitEconomics } from "@launchreel/core";
import { purchasedPacks } from "@/lib/ledger";
import { getDb } from "@/lib/db";
import { notFound, redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { PageBody, PageHeader } from "@/components/ui/page";
import { isDemo } from "@/lib/demo";
import { isAdmin, requireUser } from "@/lib/user";
import { Stat } from "../../dashboard/stat";

export const metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

// Unit economics from real, metered jobs: the 30-day numbers (Taibanaz, 1 Dec 2026: the launch funnel, the margin by
// pack and the recent jobs list removed; the sidebar's Admin opens on Skills, which links here).
export default async function Admin() {
  if (isDemo) redirect("/dashboard");
  const user = await requireUser();
  if (!isAdmin(user.id)) notFound();

  const db = await getDb();
  const since = new Date(Date.now() - 30 * 86400_000);
  const jobs = await db.job.findMany({ where: { finishedAt: { gte: since } }, orderBy: { finishedAt: "desc" }, take: 500 });
  const done = jobs.filter((j) => j.status === "SUCCEEDED");
  const failed = jobs.filter((j) => j.status === "FAILED");
  const totalCogs = jobs.reduce((a, j) => a + unitEconomics(j).total, 0); // failed jobs still cost tokens
  const perVideo = done.length ? totalCogs / done.length : 0;
  const avg = (f: (j: (typeof jobs)[number]) => number | null) => (done.length ? done.reduce((a, j) => a + (f(j) ?? 0), 0) / done.length : 0);
  const p90 = done.map((j) => unitEconomics(j).total).sort((a, b) => a - b)[Math.floor(done.length * 0.9)] ?? 0;
  // Pack revenue by currency: the ledger records the packs, plus "@INR" for rupees ("purchase:CREATOR@INR").
  // A payment's credits and reel credits are separate lines with the same reason: each counts only its own packs.
  const purchases = await db.creditEntry.findMany({ where: { reason: { startsWith: "purchase:" }, createdAt: { gte: since } }, select: { reason: true, balance: true } });
  const revenue = { usd: 0, inr: 0 };
  for (const p of purchases) {
    const { keys, reelKeys, currency } = purchasedPacks(p.reason.slice("purchase:".length));
    const prices = p.balance === "reels" ? reelKeys.map((k) => REEL_PACKS[k]) : keys.map((k) => PACKS[k]);
    for (const price of prices) {
      if (currency === "INR") revenue.inr += price.priceInr;
      else revenue.usd += price.priceUsd;
    }
  }

  return (
    <>
      <PageHeader
        title="Unit economics"
        description="Last 30 days, from metered jobs. Failed renders count toward cost."
        actions={<ButtonLink href="/admin/skills" size="sm">Skills</ButtonLink>}
      />
      <PageBody className="space-y-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Videos delivered" value={done.length} />
          <Stat label="Failure rate" value={`${jobs.length ? Math.round((failed.length / jobs.length) * 100) : 0}%`} />
          <Stat label="Cost per delivered video" value={`$${perVideo.toFixed(2)}`} hint={`p90 $${p90.toFixed(2)}`} />
          <Stat label="Pack revenue" value={`$${revenue.usd}`} hint={`${revenue.inr ? `+ ₹${revenue.inr.toLocaleString("en-IN")} · ` : ""}30-day cost $${totalCogs.toFixed(0)}`} />
          <Stat label="Avg. turns" value={avg((j) => j.numTurns).toFixed(0)} />
          <Stat label="Avg. output tokens" value={`${(avg((j) => j.outputTokens) / 1000).toFixed(0)}k`} />
          <Stat label="Avg. cache reads" value={`${(avg((j) => j.cacheReadTokens) / 1e6).toFixed(2)}M`} />
        </div>
      </PageBody>
    </>
  );
}
