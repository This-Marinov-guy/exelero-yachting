import { NextRequest, NextResponse } from "next/server";
import { validateCheckout } from "@/lib/shop";
import { placeOrder, sendOrderEmails } from "@/lib/shopServer";
import { isPublicLocale } from "@/lib/publicLocale";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Enter your contact details." }, { status: 400 });
  if (body.website_check) return NextResponse.json({ ok: true });
  if (typeof body.request_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.request_id)) {
    return NextResponse.json({ error: "Please reload the page and send your order again." }, { status: 400 });
  }
  const validation = validateCheckout(body);
  if (!validation.data) return NextResponse.json({ error: validation.error, field: validation.field }, { status: 400 });

  let order;
  try {
    order = await placeOrder(body.request_id, { ...validation.data.details, locale: isPublicLocale(body.locale) ? body.locale : "en" }, validation.data.lines);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "OUT_OF_STOCK" || code === "UNAVAILABLE") {
      return NextResponse.json({ error: "Some items are no longer available in that quantity. Your cart has been updated; check it and send your order again.", field: "items" }, { status: 409 });
    }
    console.error("[shop] Order failed:", code || "UNKNOWN", error instanceof Error ? error.message : "");
    return NextResponse.json({ error: code === "NOT_CONFIGURED" && process.env.NODE_ENV === "development"
      ? "Shop orders are not configured locally. Add SUPABASE_SECRET_KEY or SUPABASE_DB_URL to .env.local and restart the server."
      : "We couldn't save your order. Nothing was charged; please try again." }, { status: 500 });
  }

  // The order and stock reservation are saved; a mail outage must not make the visitor order twice.
  const emailed = await sendOrderEmails(order);
  return NextResponse.json({ ok: true, reference: order.order_number, email: emailed ? "sent" : "pending" }, { status: emailed ? 200 : 202 });
}
