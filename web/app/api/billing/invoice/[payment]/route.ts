import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { dodo } from "@/lib/dodo";
import { requireUser } from "@/lib/user";

/**
 * A purchase's invoice as a PDF, from Dodo (the merchant of record, so the invoice carries the tax and any GSTIN or tax
 * id given at checkout). Only for the customer whose credits that payment bought: the ledger's `pay:<id>` line says so.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ payment: string }> }) {
  if (isDemo) return NextResponse.json({ error: "Demo mode has no invoices." }, { status: 404 });
  const user = await requireUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Sign in again, then try." }, { status: 401 });
  const { payment } = await params;
  if (!/^[A-Za-z0-9_-]{4,100}$/.test(payment)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  const owned = await (await getDb()).creditEntry.findFirst({ where: { userId: user.id, paymentRef: { in: [`pay:${payment}`, `pay:${payment}:reels`] } }, select: { id: true } });
  if (!owned) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  const pdf = await dodo()
    .invoices.payments.retrieve(payment)
    .catch(() => null);
  if (!pdf?.ok || !pdf.body) return NextResponse.json({ error: "The invoice isn't ready yet. Try again in a few minutes." }, { status: 502 });
  return new Response(pdf.body, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="hyped-invoice-${payment}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
