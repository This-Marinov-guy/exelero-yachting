import { after, NextRequest, NextResponse } from "next/server";
import { getPartnerAdminClient } from "@/lib/partnerAdmin";
import { revalidateShopPages, translateSavedProduct, validateProductInput } from "@/lib/shopServer";

export const maxDuration = 120;

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: NextRequest, { params }: Context) {
  const client = await getPartnerAdminClient();
  if (!client) return NextResponse.json({ error: "Account access required." }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const parsed = validateProductInput(body);
  if (!parsed.data) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { data: old } = await client.from("shop_products").select("name, description, category, stock").eq("id", id).maybeSingle();
  if (!old) return NextResponse.json({ error: "Product not found." }, { status: 404 });
  const textChanged = (["name", "description", "category"] as const).some(key => old[key] !== parsed.data![key]);
  // Orders reduce stock while the editor is open; only overwrite the count the editor loaded.
  const { data, error } = await client.from("shop_products")
    .update({ ...parsed.data, ...(textChanged ? { translations: {} } : {}) })
    .eq("id", id).eq("stock", Number(body.expected_stock)).select("*").maybeSingle();
  if (error) return NextResponse.json({ error: "Could not save this product. Try again." }, { status: 500 });
  if (!data) return NextResponse.json({ error: `Stock changed to ${old.stock} while you were editing, probably because of a new order. Check the stock and save again.`, stock: old.stock }, { status: 409 });
  revalidateShopPages(data.slug);
  if (textChanged || !Object.keys(data.translations ?? {}).length) after(() => translateSavedProduct(client, data));
  return NextResponse.json({ product: data });
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const client = await getPartnerAdminClient();
  if (!client) return NextResponse.json({ error: "Account access required." }, { status: 403 });
  const { id } = await params;
  const { data, error } = await client.from("shop_products").delete().eq("id", id).select("slug").maybeSingle();
  if (error) return NextResponse.json({ error: "Could not delete this product. Try again." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Product not found." }, { status: 404 });
  revalidateShopPages(data.slug);
  return NextResponse.json({ ok: true });
}
