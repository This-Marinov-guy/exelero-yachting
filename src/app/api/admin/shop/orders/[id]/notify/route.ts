import { NextRequest, NextResponse } from "next/server";
import { getPartnerAdminClient } from "@/lib/partnerAdmin";
import { readOrder, sendOrderEmails } from "@/lib/shopServer";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "This request must come from the account page." }, { status: 403 });
  }
  if (!await getPartnerAdminClient()) return NextResponse.json({ error: "Account access required." }, { status: 403 });
  const { id } = await params;
  try {
    const order = /^[0-9a-f-]{36}$/i.test(id) ? await readOrder(id) : null;
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    if (!await sendOrderEmails(order)) return NextResponse.json({ error: "Email is still unavailable. Check the mail settings and try again." }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[shop] Email retry failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Email retry could not be completed. The order is still saved." }, { status: 500 });
  }
}
