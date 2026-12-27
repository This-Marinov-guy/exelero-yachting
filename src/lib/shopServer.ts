import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { getSupabasePublicClient, logPublicDataError } from "./supabaseServer";
import { translatedFields } from "./contentTranslations";
import type { PublicLocale } from "./publicLocale";
import { MAX_GALLERY, type CheckoutDetails, type CheckoutLine, type ShopOrder, type ShopProduct } from "./shop";
import { sendOrderConfirmation, sendOrderNotification } from "./notificationService";
import { revalidatePath } from "next/cache";
import { autoTranslateObject } from "./autoTranslate";
import type { getPartnerAdminClient } from "./partnerAdmin";
import { MAX_BOAT_IMAGE_BYTES, uploadBoatImage } from "./boatDriveImages";
import type { ImportRow } from "./shopImport";

const PUBLIC_COLUMNS = "id, slug, name, description, category, sku, price, stock, image_url, gallery, translations, updated_at";

export async function getPublishedProducts(locale: PublicLocale, limit?: number): Promise<ShopProduct[]> {
  try {
    let query = getSupabasePublicClient().from("shop_products").select(PUBLIC_COLUMNS)
      .eq("status", "published").order("sort_order").order("name");
    if (limit) query = query.gt("stock", 0).limit(limit);
    const { data, error } = await query;
    if (error) throw error;
    return (data as ShopProduct[]).map(product => translatedFields(product, locale));
  } catch (error) {
    logPublicDataError("Failed to load shop products", error);
    return [];
  }
}

export async function getPublishedProduct(slug: string, locale: PublicLocale): Promise<ShopProduct | null> {
  const { data, error } = await getSupabasePublicClient().from("shop_products").select(PUBLIC_COLUMNS)
    .eq("status", "published").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return data ? translatedFields(data as ShopProduct, locale) : null;
}

type OrderError = Error & { code?: string; productId?: string };

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

// Same credentials as inquiries: the secret key, or the transaction pooler URL.
async function withDatabase<T>(api: (db: NonNullable<ReturnType<typeof serviceClient>>) => Promise<T>, sql: (db: postgres.Sql) => Promise<T>): Promise<T> {
  const client = serviceClient();
  if (client) return api(client);
  const connectionString = process.env.SUPABASE_DB_URL?.trim();
  if (!connectionString) throw Object.assign(new Error("Shop order storage is not configured."), { code: "NOT_CONFIGURED" });
  const db = postgres(connectionString, { max: 1, prepare: false, connect_timeout: 10, idle_timeout: 10 });
  try {
    return await sql(db);
  } finally {
    await db.end({ timeout: 5 });
  }
}

export async function placeOrder(id: string, details: CheckoutDetails & { locale: PublicLocale }, lines: CheckoutLine[]): Promise<ShopOrder> {
  const fail = (message: string, detail?: string): never => {
    throw Object.assign(new Error(message), { code: message, productId: detail }) as OrderError;
  };
  return withDatabase(
    async db => {
      const { data, error } = await db.rpc("place_shop_order", { p_id: id, p_customer: details, p_lines: lines }).single();
      if (error) fail(error.message, error.details ?? undefined);
      return data as ShopOrder;
    },
    async sql => {
      try {
        const [row] = await sql<ShopOrder[]>`select * from public.place_shop_order(${id}, ${sql.json(details)}, ${sql.json(lines)})`;
        return row;
      } catch (error) {
        const pg = error as { message?: string; detail?: string };
        return fail(pg.message || "UNKNOWN", pg.detail);
      }
    },
  );
}

export async function readOrder(id: string): Promise<ShopOrder | null> {
  return withDatabase(
    async db => {
      const { data, error } = await db.from("shop_orders").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as ShopOrder | null;
    },
    async sql => (await sql<ShopOrder[]>`select * from public.shop_orders where id = ${id}`)[0] ?? null,
  );
}

async function markNotified(id: string, column: "customer_notified_at" | "team_notified_at") {
  const at = new Date().toISOString();
  await withDatabase(
    async db => {
      const { error } = await db.from("shop_orders").update({ [column]: at }).eq("id", id);
      if (error) throw error;
    },
    async sql => { await sql`update public.shop_orders set ${sql({ [column]: at })} where id = ${id}`; },
  );
}

// shortcut: no delivery lease like inquiries, so two simultaneous retries can send one duplicate email; add a lease if retries become automatic.
export async function sendOrderEmails(order: ShopOrder): Promise<boolean> {
  let complete = true;
  for (const [column, send] of [["customer_notified_at", sendOrderConfirmation], ["team_notified_at", sendOrderNotification]] as const) {
    if (order[column]) continue;
    // shortcut: team email is off while the shop is tested, so orders show "team notification" pending; remove this line before launch.
    if (column === "team_notified_at") continue;
    try {
      await send(order);
      await markNotified(order.id, column);
    } catch (error) {
      complete = false;
      console.error(`[shop] ${column} email failed for order ${order.id}:`, error instanceof Error ? error.message : error);
    }
  }
  return complete;
}

export type ProductInput = Pick<ShopProduct, "name" | "description" | "category" | "sku" | "price" | "stock" | "image_url" | "gallery" | "status">;

export function validateProductInput(value: unknown): { data?: ProductInput; error?: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Product details are required." };
  const input = value as Record<string, unknown>;
  const text = (key: string) => typeof input[key] === "string" ? (input[key] as string).trim() : "";
  const name = text("name"), description = text("description"), category = text("category"), sku = text("sku"), image = text("image_url");
  const price = Number(input.price), stock = Number(input.stock);
  if (!name || name.length > 160) return { error: "Enter a product name of up to 160 characters." };
  if (input.status !== "draft" && input.status !== "published") return { error: "Choose draft or published." };
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000 || Math.abs(Math.round(price * 100) - price * 100) > 1e-6) return { error: "Enter a price in euros, such as 24.90." };
  if (!Number.isInteger(stock) || stock < 0 || stock > 100_000) return { error: "Enter the stock as a whole number, 0 or more." };
  if (description.length > 10000 || category.length > 80 || sku.length > 60) return { error: "Shorten the description, category or SKU." };
  const uploaded = (url: string) => /^\/api\/boat-images\/[a-zA-Z0-9_-]{10,}$/.test(url);
  const gallery = Array.isArray(input.gallery) ? input.gallery : [];
  if (image && !uploaded(image)) return { error: "Upload the product photo again." };
  if (gallery.length > MAX_GALLERY || !gallery.every(url => typeof url === "string" && uploaded(url))) return { error: `Upload up to ${MAX_GALLERY} more photos again.` };
  if (input.status === "published" && !image) return { error: "Add a product photo before publishing." };
  return { data: { name, description, category, sku: sku || null, price, stock, image_url: image, gallery: gallery as string[], status: input.status } };
}

export function productSlug(name: string) {
  return name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-+|-+$/g, "") || "product";
}

export function revalidateShopPages(slug?: string) {
  revalidatePath("/", "page");
  revalidatePath("/shop");
  revalidatePath("/sitemap.xml");
  if (slug) revalidatePath(`/shop/${slug}`);
}

type AdminClient = NonNullable<Awaited<ReturnType<typeof getPartnerAdminClient>>>;

export async function translateSavedProduct(client: AdminClient, product: ShopProduct) {
  try {
    const translations = await autoTranslateObject({ name: product.name, description: product.description, category: product.category }, ["name", "description", "category"]);
    if (!translations) return;
    const { error } = await client.from("shop_products").update({ translations }).eq("id", product.id).eq("updated_at", product.updated_at);
    if (error) throw error;
    revalidateShopPages(product.slug);
  } catch (error) {
    console.error("Product translation failed:", error instanceof Error ? error.message : error);
  }
}

// Readable slugs like boat listings (name, name-2, name-3); a clash with a simultaneous save is retried once.
export async function insertProduct(client: AdminClient, input: ProductInput): Promise<ShopProduct> {
  const base = productSlug(input.name);
  for (let attempt = 0; ; attempt++) {
    const { data: taken, error: lookupError } = await client.from("shop_products").select("slug").or(`slug.eq.${base},slug.like.${base}-%`);
    if (lookupError) throw lookupError;
    const used = new Set(taken.map(row => row.slug));
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    const { data, error } = await client.from("shop_products").insert({ ...input, slug }).select("*").single();
    if (!error) return data as ShopProduct;
    if (error.code !== "23505" || attempt) throw error;
  }
}

// IPv4-mapped IPv6 (::ffff:a.b.c.d) is matched against the IPv4 ranges by BlockList itself.
const PRIVATE_ADDRESSES = new BlockList();
for (const [network, prefix] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) PRIVATE_ADDRESSES.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) PRIVATE_ADDRESSES.addSubnet(network, prefix, "ipv6");

async function assertPublicHost(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true }).catch(() => []);
  if (!addresses.length || addresses.some(({ address, family }) => PRIVATE_ADDRESSES.check(address, family === 6 ? "ipv6" : "ipv4"))) throw new Error("use a public https:// image link");
}

// Supplier photos are copied into our own storage; the shop never links to the supplier's files.
export async function importProductImage(url: string): Promise<string> {
  let response: Response | undefined;
  try {
    // Redirects are followed by hand so every hop is checked against internal addresses.
    // shortcut: the connection is not pinned to the checked address (DNS rebinding window); pin it with an undici Agent if imports open beyond invited accounts.
    let target = new URL(url);
    for (let hop = 0; ; hop++) {
      if (target.protocol !== "https:") throw new Error("use a public https:// image link");
      await assertPublicHost(target.hostname);
      response = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { Accept: "image/jpeg,image/png,image/webp" } });
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) break;
      if (hop >= 3) throw new Error("the link redirects too many times");
      target = new URL(location, target);
    }
  } catch (error) {
    throw new Error(`${url}: ${error instanceof Error && /^(use a public|the link redirects)/.test(error.message) ? error.message : "the image could not be downloaded"}.`);
  }
  if (!response.ok) throw new Error(`${url}: the image could not be downloaded (HTTP ${response.status}).`);
  if (Number(response.headers.get("content-length") || 0) > MAX_BOAT_IMAGE_BYTES) throw new Error(`${url}: the image is larger than 20 MB.`);
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  try {
    return (await uploadBoatImage(new File([await response.arrayBuffer()], "import", { type }), "product", ["Shop"])).url;
  } catch (error) {
    throw new Error(`${url}: ${error instanceof Error ? error.message : "the image could not be saved."}`);
  }
}

export type ImportResult = { product: ShopProduct; created: boolean; textChanged: boolean; warning?: string };

// One import row: matches an existing product by SKU, otherwise creates one. Empty cells keep the current value.
export async function importProduct(client: AdminClient, row: ImportRow): Promise<ImportResult> {
  const { data: matches, error: lookupError } = await client.from("shop_products").select("*").eq("sku", row.sku).limit(2);
  if (lookupError) throw new Error("Could not check existing products. Try again.");
  if (matches.length > 1) throw new Error(`Two products already use SKU ${row.sku}. Give one of them another SKU in the editor first.`);
  const existing = matches[0] as ShopProduct | undefined;
  if (!existing && (!row.name || row.price === undefined)) throw new Error("A new product needs a name and a price.");

  let photos = existing ? [existing.image_url, ...(existing.gallery ?? [])].filter(Boolean) : [];
  if (row.image_urls?.length) {
    photos = [];
    for (const url of row.image_urls) photos.push(await importProductImage(url));
  }
  const wantsPublished = row.published ?? (existing ? existing.status === "published" : true);
  const input = {
    name: row.name ?? existing!.name,
    description: row.description ?? existing?.description ?? "",
    category: row.category ?? existing?.category ?? "",
    sku: row.sku,
    price: row.price ?? existing!.price,
    stock: row.stock ?? existing?.stock ?? 0,
    image_url: photos[0] ?? "",
    gallery: photos.slice(1),
    status: wantsPublished && photos.length ? "published" : "draft",
  };
  const parsed = validateProductInput(input);
  if (!parsed.data) throw new Error(parsed.error);
  const warning = wantsPublished && !photos.length ? "Saved as a draft: add a photo to publish it." : undefined;

  if (!existing) {
    const product = await insertProduct(client, parsed.data).catch(() => { throw new Error("Could not save this product. Try again."); });
    return { product, created: true, textChanged: true, warning };
  }
  const textChanged = (["name", "description", "category"] as const).some(key => existing[key] !== parsed.data![key]);
  // Leave stock alone unless the sheet sets it, so orders placed meanwhile are not overwritten.
  const { stock, ...rest } = parsed.data;
  const { data, error } = await client.from("shop_products")
    .update({ ...rest, ...(row.stock !== undefined ? { stock } : {}), ...(textChanged ? { translations: {} } : {}) })
    .eq("id", existing.id).select("*").single();
  if (error) throw new Error("Could not save this product. Try again.");
  return { product: data as ShopProduct, created: false, textChanged, warning };
}
