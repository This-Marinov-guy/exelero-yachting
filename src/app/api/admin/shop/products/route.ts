import { after, NextRequest, NextResponse } from "next/server";
import { getPartnerAdminClient } from "@/lib/partnerAdmin";
import { insertProduct, revalidateShopPages, translateSavedProduct, validateProductInput } from "@/lib/shopServer";

export const maxDuration = 120;

export async function POST(request: NextRequest) {
  const client = await getPartnerAdminClient();
  if (!client) return NextResponse.json({ error: "Account access required." }, { status: 403 });
  const parsed = validateProductInput(await request.json().catch(() => null));
  if (!parsed.data) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const data = await insertProduct(client, parsed.data).catch(() => null);
  if (!data) return NextResponse.json({ error: "Could not save this product. Try again." }, { status: 500 });
  revalidateShopPages(data.slug);
  after(() => translateSavedProduct(client, data));
  return NextResponse.json({ product: data }, { status: 201 });
}
