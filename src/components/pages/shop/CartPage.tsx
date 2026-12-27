"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { ArrowLeft, CheckCircle2, LoaderCircle, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import Link from "@/components/commonComponents/LocalizedLink";
import { usePublicLocale } from "@/app/i18n/i18n-context";
import { usePublicError, usePublicText } from "@/lib/usePublicText";
import { getSupabaseBrowserClient } from "@/lib/supabaseClient";
import { translatedFields } from "@/lib/contentTranslations";
import { formatEuro, orderReference, validateCheckout, type ShopProduct } from "@/lib/shop";
import { useCart, writeCart } from "@/lib/shopCart";
import styles from "@/components/commonComponents/InquiryForm.module.scss";

const DEFAULT_COUNTRY: Record<string, string> = { bg: "Bulgaria", ro: "Romania", sr: "Serbia" };

export function useCartProducts() {
  const locale = usePublicLocale();
  const lines = useCart();
  const [products, setProducts] = useState<Map<string, ShopProduct> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const ids = lines.map(line => line.product_id).sort().join(",");

  const load = useCallback(async () => {
    setLoadFailed(false);
    if (!ids) { setProducts(new Map()); return; }
    try {
      const { data, error } = await getSupabaseBrowserClient().from("shop_products")
        .select("id, slug, name, category, sku, price, stock, image_url, translations").in("id", ids.split(","));
      if (error) throw error;
      setProducts(new Map((data as ShopProduct[]).map(product => [product.id, translatedFields(product, locale)])));
    } catch {
      setLoadFailed(true);
    }
  }, [ids, locale]);

  useEffect(() => { void load(); }, [load]);

  const rows = products ? lines.map(line => ({ line, product: products.get(line.product_id) })) : [];
  const available = rows.filter(row => row.product && row.product.stock > 0);
  const total = available.reduce((sum, { line, product }) => sum + product!.price * Math.min(line.quantity, product!.stock), 0);
  return { lines, products, loadFailed, load, rows, available, total };
}

export function CartItems({ cart, disabled = false, children }: { cart: ReturnType<typeof useCartProducts>; disabled?: boolean; children?: React.ReactNode }) {
  const tr = usePublicText();
  const locale = usePublicLocale();
  const { lines, rows, total } = cart;

  function setQuantity(productId: string, quantity: number) {
    writeCart(quantity > 0 ? lines.map(line => line.product_id === productId ? { ...line, quantity } : line) : lines.filter(line => line.product_id !== productId));
  }

  return <section aria-label={tr("Items in your cart")}>
    <ul className="shop-cart-lines">
      {rows.map(({ line, product }) => <li key={line.product_id} data-unavailable={!product || product.stock <= 0 || undefined}>
        <div className="shop-cart-lines__media">{product?.image_url && <Image src={product.image_url} alt="" fill sizes="88px" quality={72} />}</div>
        <div className="shop-cart-lines__info">
          {product ? <Link href={`/shop/${product.slug}`}>{product.name}</Link> : <span>{tr("This product is no longer available")}</span>}
          {product && product.stock > 0 && <span>{formatEuro(product.price, locale)}</span>}
          {product && product.stock <= 0 && <span className="shop-cart-lines__warning">{tr("Out of stock, it will not be ordered")}</span>}
          {product && product.stock > 0 && line.quantity > product.stock && <span className="shop-cart-lines__warning">{tr("Only {count} left").replace("{count}", String(product.stock))}</span>}
        </div>
        {product && product.stock > 0 && <div className="shop-quantity" role="group" aria-label={`${tr("Quantity")}: ${product.name}`}>
          <button type="button" aria-label={tr("Decrease quantity")} disabled={disabled} onClick={() => setQuantity(line.product_id, Math.min(line.quantity, product.stock) - 1)}><Minus size={16} aria-hidden="true" /></button>
          <output aria-live="polite">{Math.min(line.quantity, product.stock)}</output>
          <button type="button" aria-label={tr("Increase quantity")} disabled={disabled || line.quantity >= product.stock} onClick={() => setQuantity(line.product_id, line.quantity + 1)}><Plus size={16} aria-hidden="true" /></button>
        </div>}
        <button type="button" className="shop-remove" disabled={disabled} aria-label={`${tr("Remove")}: ${product?.name ?? ""}`} onClick={() => setQuantity(line.product_id, 0)}><Trash2 size={18} aria-hidden="true" /></button>
      </li>)}
    </ul>
    <div className="shop-cart-summary">
      <p className="shop-cart-total"><span>{tr("Total incl. VAT")}</span><strong>{formatEuro(total, locale)}</strong></p>
      <p className="shop-payment-note">{tr("Delivery costs, if any, are confirmed on your invoice before you pay.")}</p>
      {children}
    </div>
  </section>;
}

export default function CartPage() {
  const tr = usePublicText();
  const localError = usePublicError();
  const locale = usePublicLocale();
  const prefix = useId();
  const cart = useCartProducts();
  const { products, loadFailed, load, rows, available, total } = cart;
  const [isCompany, setIsCompany] = useState(false);
  const [sending, setSending] = useState(false);
  const [invalidField, setInvalidField] = useState<string>();
  const [placed, setPlaced] = useState<{ reference: string; email: string } | null>(null);
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    const items = available.map(({ line, product }) => ({ product_id: line.product_id, quantity: Math.min(line.quantity, product!.stock) }));
    const values = { ...Object.fromEntries(new FormData(form)), is_company: isCompany, items };
    const validation = validateCheckout(values);
    if (!validation.data) {
      setInvalidField(validation.field);
      toast.error(localError(validation.error, "We couldn't send your order. Please try again."));
      (form.elements.namedItem(validation.field) as HTMLElement | null)?.focus();
      return;
    }
    const fingerprint = JSON.stringify(values);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, id: crypto.randomUUID() };
    setSending(true);
    setInvalidField(undefined);
    try {
      const response = await fetch("/api/shop/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, locale, request_id: attempt.current.id }),
      });
      const result = await response.json().catch(() => null);
      if (response.status === 409) void load();
      if (!response.ok || result?.ok !== true) throw new Error(result?.error || "We couldn't send your order. Please try again.");
      setPlaced({ reference: orderReference(result.reference), email: String(validation.data.details.email) });
      attempt.current = null;
      writeCart([]);
      window.scrollTo({ top: 0 });
    } catch (error) {
      toast.error(error instanceof Error && !(error instanceof TypeError) ? localError(error.message, "We couldn't send your order. Please try again.") : tr("We couldn't send your order. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  }

  if (placed) return <main className="shop-page shop-cart-page container">
    <section className="shop-confirmation" role="status">
      <CheckCircle2 size={40} aria-hidden="true" />
      <h1>{tr("Thank you, your order request has been sent")}</h1>
      <p>{tr("Order reference")}: <strong>{placed.reference}</strong></p>
      <p>{tr("No payment has been taken. We will confirm availability and email you an invoice with payment details, usually within one business day.")} {tr("A confirmation has been sent to")} <strong>{placed.email}</strong>.</p>
      <Link href="/shop" className="btn-solid">{tr("Continue shopping")}</Link>
    </section>
  </main>;

  const control = (name: string) => ({ id: `${prefix}-${name}`, name, "aria-invalid": invalidField === name || undefined });
  const field = (name: string, label: string, props: Record<string, unknown> = {}, optional = false) => <div className={styles.field}>
    <label htmlFor={`${prefix}-${name}`}>{tr(label)}{optional && <span> {tr("(optional)")}</span>}</label>
    <input {...control(name)} type="text" required={!optional} {...props} />
  </div>;

  return <main className="shop-page shop-cart-page container">
    <Link href="/shop" className="shop-back"><ArrowLeft size={18} aria-hidden="true" />{tr("Continue shopping")}</Link>
    <h1>{tr("Your cart")}</h1>
    {loadFailed ? <div className="shop-empty"><h2>{tr("Your cart could not be loaded")}</h2><p>{tr("Check your connection and try again. Your items are still saved in this browser.")}</p><button type="button" className="btn-solid" onClick={() => void load()}>{tr("Try again")}</button></div>
      : !products ? <div className="shop-cart-skeleton" aria-busy="true" aria-label={tr("Loading your cart")}><div /><div /><div /></div>
      : !rows.length ? <div className="shop-empty"><h2>{tr("Your cart is empty")}</h2><p>{tr("Browse the shop and add the items you need.")}</p><Link href="/shop" className="btn-solid">{tr("Browse the shop")}</Link></div>
      : <div className="shop-cart-layout">
        <CartItems cart={cart} disabled={sending} />

        {available.length > 0 ? <form className={`${styles.form} shop-checkout`} aria-label={tr("Order details")} aria-busy={sending} noValidate onSubmit={submit} onInput={() => setInvalidField(undefined)}>
          <fieldset disabled={sending}>
            <legend>{tr("Your contact details")}</legend>
            {field("name", "Full name", { autoComplete: "name", maxLength: 120 })}
            {field("email", "Email", { type: "email", inputMode: "email", autoComplete: "email", maxLength: 254 })}
            {field("phone", "Phone", { type: "tel", inputMode: "tel", autoComplete: "tel", maxLength: 50 })}
          </fieldset>
          <fieldset disabled={sending}>
            <legend>{tr("Delivery address")}</legend>
            {field("address", "Street and number", { autoComplete: "street-address", maxLength: 300 })}
            <div className="shop-checkout__pair">
              {field("postal_code", "Postal code", { autoComplete: "postal-code", maxLength: 20 })}
              {field("city", "City", { autoComplete: "address-level2", maxLength: 120 })}
            </div>
            {field("country", "Country", { autoComplete: "country-name", maxLength: 80, defaultValue: tr(DEFAULT_COUNTRY[locale] ?? "") })}
          </fieldset>
          <fieldset disabled={sending}>
            <legend className="visually-hidden">{tr("Invoice")}</legend>
            <label className="shop-checkout__check"><input type="checkbox" checked={isCompany} onChange={event => setIsCompany(event.target.checked)} />{tr("I need an invoice for a company")}</label>
            {isCompany && <>
              {field("company_name", "Company name", { autoComplete: "organization", maxLength: 160 })}
              {field("company_vat", "VAT or registration number", { maxLength: 40 })}
              <div className={styles.field}>
                <label htmlFor={`${prefix}-company_address`}>{tr("Registered address")} <span>{tr("(optional)")}</span></label>
                <input {...control("company_address")} type="text" maxLength={300} aria-describedby={`${prefix}-company-hint`} />
                <small id={`${prefix}-company-hint`}>{tr("Leave blank if it is the same as the delivery address.")}</small>
              </div>
            </>}
            <div className={styles.field}>
              <label htmlFor={`${prefix}-note`}>{tr("Note")} <span>{tr("(optional)")}</span></label>
              <textarea {...control("note")} rows={3} maxLength={2000} />
            </div>
            <div className={styles.honeypot} aria-hidden="true"><label htmlFor={`${prefix}-website`}>Website</label><input id={`${prefix}-website`} name="website_check" tabIndex={-1} autoComplete="off" /></div>
          </fieldset>
          <button type="submit" className={styles.submit} disabled={sending}>{sending && <LoaderCircle size={18} className={styles.spinner} aria-hidden="true" />}{sending ? tr("Sending…") : `${tr("Send order request")} · ${formatEuro(total, locale)}`}</button>
          <p className="shop-payment-note">{tr("No payment now. We will email you an invoice with payment details.")}</p>
        </form> : <div className="shop-empty"><h2>{tr("Nothing in your cart can be ordered right now")}</h2><p>{tr("Remove the unavailable items or browse the shop for alternatives.")}</p><Link href="/shop" className="btn-solid">{tr("Browse the shop")}</Link></div>}
      </div>}
  </main>;
}
