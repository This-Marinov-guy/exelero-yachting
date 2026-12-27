import { after, NextRequest, NextResponse } from "next/server";
import { getPartnerAdminClient } from "@/lib/partnerAdmin";
import { readImportRows } from "@/lib/shopImport";
import { importProduct, revalidateShopPages, translateSavedProduct } from "@/lib/shopServer";

export const runtime = "nodejs";
export const maxDuration = 120;

// One sheet row per request, so the page can show progress and a slow supplier image only affects its own row.
export async function POST(request: NextRequest) {
  const client = await getPartnerAdminClient();
  if (!client) return NextResponse.json({ error: "Account access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.header) || !Array.isArray(body?.cells) || !Number.isInteger(body?.line)) return NextResponse.json({ error: "Send one row of the import file." }, { status: 400 });
  const { rows, errors } = readImportRows([body.header, body.cells], body.line);
  if (!rows[0]) return NextResponse.json({ error: errors[0] ?? "This row is empty." }, { status: 400 });
  try {
    const { product, created, textChanged, warning } = await importProduct(client, rows[0]);
    revalidateShopPages(product.slug);
    if (textChanged || !Object.keys(product.translations ?? {}).length) after(() => translateSavedProduct(client, product));
    return NextResponse.json({ product, created, warning }, { status: created ? 201 : 200 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not import this row. Try again." }, { status: 422 });
  }
}
