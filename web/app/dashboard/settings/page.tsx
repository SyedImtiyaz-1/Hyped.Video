import { PACKS, REEL_PACKS } from "@launchreel/core";
import { getDb } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { purchasedPacks } from "@/lib/ledger";
import { requireUser } from "@/lib/user";
import { SettingsView, type Purchase } from "./settings-view";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

/**
 * Settings, in the parts Cardboard's have (Taibanaz, 3 Nov): Profile, Security, Plan & billing, Preferences, and
 * Notifications (1 Dec). Its own menu on the left, that part's cards on the right; `?tab=` opens a part, and switching
 * parts happens in the page (settings-view.tsx).
 */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [user, { tab }] = await Promise.all([requireUser(), searchParams]);
  // Their purchases, newest first, one row a payment (a payment that bought credits and reels has two ledger lines).
  const entries = isDemo
    ? []
    : await (await getDb()).creditEntry.findMany({
        where: { userId: user.id, reason: { startsWith: "purchase:" }, paymentRef: { startsWith: "pay:" } },
        orderBy: { createdAt: "desc" },
        take: 60,
        select: { reason: true, paymentRef: true, createdAt: true },
      });
  const purchases: Purchase[] = [];
  for (const e of entries) {
    const id = e.paymentRef!.slice("pay:".length).replace(/:reels$/, "");
    if (purchases.some((p) => p.id === id)) continue;
    const { keys, reelKeys, currency } = purchasedPacks(e.reason.slice("purchase:".length));
    const inr = currency === "INR";
    const amount = [...keys.map((k) => PACKS[k]), ...reelKeys.map((k) => REEL_PACKS[k])].reduce((sum, p) => sum + (inr ? p.priceInr : p.priceUsd), 0);
    purchases.push({
      id,
      date: e.createdAt.toISOString(),
      label: [...keys.map((k) => PACKS[k].name), ...reelKeys.map((k) => REEL_PACKS[k].name)].join(" + ") || "Purchase",
      amount: inr ? `₹${amount.toLocaleString("en-IN")}` : `$${amount}`,
    });
  }
  return (
    <SettingsView
      tab={tab}
      demo={isDemo}
      email={user.email ?? ""}
      since={user.createdAt.toISOString()}
      credits={user.credits}
      reelCredits={user.reelCredits}
      plan={user.plan}
      notify={{ notifyReady: user.notifyReady, notifyFailed: user.notifyFailed, notifyLowCredits: user.notifyLowCredits, notifyNews: user.notifyNews }}
      showcase={user.showcaseOk}
      purchases={purchases.slice(0, 30)}
      portal={Boolean(user.billingCustomerId)}
    />
  );
}
