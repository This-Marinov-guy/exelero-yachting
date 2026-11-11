import { NextResponse } from "next/server";
import { getPartnerAdminClient } from "@/lib/partnerAdmin";
import { revalidateBoatPages } from "@/lib/boatRevalidate";

type Context = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(_: Request, { params }: Context) {
  const client = await getPartnerAdminClient();
  if (!client) return NextResponse.json({ error: "Account access required." }, { status: 403 });

  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid listing." }, { status: 400 });

  const { data: boat, error } = await client.from("boats").select("slug").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not check this listing." }, { status: 502 });
  if (!boat) return NextResponse.json({ error: "Listing not found." }, { status: 404 });

  revalidateBoatPages(boat.slug);
  return NextResponse.json({ ok: true });
}
