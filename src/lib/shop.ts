import type { PublicLocale } from "./publicLocale";

export type ShopProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  sku: string | null;
  price: number;
  stock: number;
  image_url: string;
  gallery: string[];
  status: "draft" | "published";
  sort_order: number;
  translations: Record<string, { name?: string; description?: string; category?: string }>;
  created_at: string;
  updated_at: string;
};

export type ShopOrderItem = { product_id: string; name: string; sku: string | null; price: number; quantity: number };

export const SHOP_ORDER_STATUSES = ["new", "confirmed", "shipped", "completed", "cancelled"] as const;
export type ShopOrderStatus = (typeof SHOP_ORDER_STATUSES)[number];

export type ShopOrder = {
  id: string;
  order_number: number;
  status: ShopOrderStatus;
  name: string;
  email: string;
  phone: string;
  company_name: string | null;
  company_vat: string | null;
  company_address: string | null;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  note: string | null;
  items: ShopOrderItem[];
  total: number;
  locale: string;
  internal_note: string | null;
  customer_notified_at: string | null;
  team_notified_at: string | null;
  created_at: string;
};

export const LOW_STOCK = 3;
export const MAX_GALLERY = 8;

export const orderReference = (orderNumber: number) => `EX-${orderNumber}`;

export function formatEuro(amount: number, locale: PublicLocale | string = "en") {
  return new Intl.NumberFormat(locale === "sr" ? "sr-Latn-RS" : locale === "en" ? "en-IE" : locale, {
    style: "currency",
    currency: "EUR",
  }).format(Number(amount));
}

export type CheckoutDetails = {
  name: string;
  email: string;
  phone: string;
  company_name: string;
  company_vat: string;
  company_address: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  note: string;
};

export type CheckoutLine = { product_id: string; quantity: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Shared by the checkout form and the order route so both report the same field.
export function validateCheckout(body: Record<string, unknown>):
  { data: { details: CheckoutDetails; lines: CheckoutLine[] }; error?: never; field?: never } | { error: string; field: string; data?: never } {
  const text = (key: string) => typeof body[key] === "string" ? (body[key] as string).trim() : "";
  const details = Object.fromEntries(
    ["name", "email", "phone", "company_name", "company_vat", "company_address", "address", "city", "postal_code", "country", "note"].map(key => [key, text(key)]),
  ) as CheckoutDetails;
  if (!details.name || details.name.length > 120 || /[\r\n]/.test(details.name)) return { error: "Enter your name, using up to 120 characters.", field: "name" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) || details.email.length > 254) return { error: "Enter an email address such as name@example.com.", field: "email" };
  if (!details.phone || details.phone.length > 50 || !/^[+\d\s().\-x#]+$/i.test(details.phone)) return { error: "Enter a phone number with its country code, such as +359 88 123 4567.", field: "phone" };
  if (body.is_company === true) {
    if (!details.company_name || details.company_name.length > 160) return { error: "Enter the company name for the invoice.", field: "company_name" };
    if (!details.company_vat || details.company_vat.length > 40) return { error: "Enter the company VAT or registration number.", field: "company_vat" };
    if (details.company_address.length > 300) return { error: "Keep the invoice address within 300 characters.", field: "company_address" };
  } else {
    details.company_name = details.company_vat = details.company_address = "";
  }
  if (!details.address || details.address.length > 300) return { error: "Enter the street and number for delivery.", field: "address" };
  if (!details.city || details.city.length > 120) return { error: "Enter the delivery city.", field: "city" };
  if (!details.postal_code || details.postal_code.length > 20) return { error: "Enter the delivery postal code.", field: "postal_code" };
  if (!details.country || details.country.length > 80) return { error: "Enter the delivery country.", field: "country" };
  if (details.note.length > 2000) return { error: "Keep your note within 2,000 characters.", field: "note" };

  const raw = Array.isArray(body.items) ? body.items : [];
  const lines: CheckoutLine[] = [];
  for (const item of raw) {
    const line = item as Record<string, unknown>;
    const quantity = Number(line?.quantity);
    if (typeof line?.product_id !== "string" || !UUID.test(line.product_id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 999 ||
        lines.some(existing => existing.product_id === line.product_id)) return { error: "Your cart could not be read. Refresh the page and try again.", field: "items" };
    lines.push({ product_id: line.product_id, quantity });
  }
  if (!lines.length || lines.length > 50) return { error: "Your cart is empty. Add a product before sending your order.", field: "items" };
  return { data: { details, lines } };
}
