"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import { ExternalLink, FileUp, ImagePlus, Pencil, Plus, X } from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "reactstrap";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabaseClient";
import { uploadSiteImage } from "@/lib/siteImageClient";
import { formatEuro, LOW_STOCK, MAX_GALLERY, type ShopProduct } from "@/lib/shop";
import { useUnsavedChanges } from "../useUnsavedChanges";
import PartnerImageUpload from "../partners/PartnerImageUpload";
import CharterInquirySkeleton from "../profile/CharterInquirySkeleton";
import styles from "../AdminShell.module.scss";
import panel from "../profile/CharterInquiries.module.scss";
import local from "./Shop.module.scss";
import ShopImport from "./ShopImport";

type Draft = { id?: string; name: string; category: string; sku: string; price: string; stock: string; expected_stock: number; image_url: string; gallery: string[]; description: string; published: boolean };

const emptyDraft: Draft = { name: "", category: "", sku: "", price: "", stock: "0", expected_stock: 0, image_url: "", gallery: [], description: "", published: true };
const toDraft = (product: ShopProduct): Draft => ({
  id: product.id, name: product.name, category: product.category, sku: product.sku ?? "", price: Number(product.price).toFixed(2),
  stock: String(product.stock), expected_stock: product.stock, image_url: product.image_url, gallery: product.gallery ?? [], description: product.description, published: product.status === "published",
});
const stockState = (stock: number) => stock <= 0 ? "out" : stock <= LOW_STOCK ? "low" : "in";

export default function ShopProducts() {
  const [items, setItems] = useState<ShopProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"save" | "upload" | "delete" | null>(null);
  const [importing, setImporting] = useState(false);
  useUnsavedChanges(dirty || !!busy);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const { data, error } = await getSupabaseBrowserClient().from("shop_products").select("*").order("sort_order").order("name");
      if (error) throw error;
      setItems(data as ShopProduct[]);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter(item => (stockFilter === "all" || (stockFilter === "draft" ? item.status === "draft" : stockState(item.stock) === stockFilter))
      && (!term || [item.name, item.category, item.sku].some(value => String(value ?? "").toLowerCase().includes(term))));
  }, [items, query, stockFilter]);

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(current => current && { ...current, [key]: value });
    setDirty(true);
  }

  function close() {
    if (busy || (dirty && !window.confirm("Discard unsaved product changes?"))) return;
    setDraft(null);
    setDirty(false);
  }

  async function upload(file: File) {
    if (busy) return;
    setBusy("upload");
    try {
      change("image_url", await uploadSiteImage(file, "shop", "product"));
      toast.success("Photo uploaded. Save the product to apply it.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Photo upload failed. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function uploadMore(files: File[]) {
    if (busy || !draft) return;
    const room = MAX_GALLERY - draft.gallery.length;
    if (files.length > room) toast.info(`Only ${room} more photo${room === 1 ? "" : "s"} fit; the rest were skipped.`);
    setBusy("upload");
    let added = 0;
    try {
      for (const file of files.slice(0, room)) {
        const url = await uploadSiteImage(file, "shop", "product");
        setDraft(current => current && { ...current, gallery: [...current.gallery, url] });
        setDirty(true);
        added++;
      }
      toast.success(`${added} photo${added === 1 ? "" : "s"} uploaded. Save the product to apply ${added === 1 ? "it" : "them"}.`);
    } catch (error) {
      toast.error(`${added ? `${added} uploaded, then one failed: ` : ""}${error instanceof Error ? error.message : "Photo upload failed. Check your connection and try again."}`);
    } finally {
      setBusy(null);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy("save");
    try {
      const response = await fetch(draft.id ? `/api/admin/shop/products/${draft.id}` : "/api/admin/shop/products", {
        method: draft.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, price: Number(draft.price.replace(",", ".")), stock: Number(draft.stock), status: draft.published ? "published" : "draft" }),
      });
      const result = await response.json().catch(() => null);
      if (response.status === 409 && typeof result?.stock === "number") {
        setDraft({ ...draft, stock: String(result.stock), expected_stock: result.stock });
        throw new Error(result.error);
      }
      if (!response.ok) throw new Error(result?.error || "Could not save this product. Your changes are still here; try again.");
      const saved = result.product as ShopProduct;
      setItems(current => draft.id ? current.map(item => item.id === saved.id ? saved : item) : [...current, saved]);
      setDraft(null);
      setDirty(false);
      toast.success(`${saved.name} saved${saved.status === "published" ? " and visible in the shop" : " as a draft"}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this product. Your changes are still here; try again.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!draft?.id || busy || !window.confirm(`Delete ${draft.name}? It disappears from the shop. Existing orders keep their item details. This cannot be undone.`)) return;
    setBusy("delete");
    try {
      const response = await fetch(`/api/admin/shop/products/${draft.id}`, { method: "DELETE" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Could not delete this product. Try again.");
      setItems(current => current.filter(item => item.id !== draft.id));
      toast.success(`${draft.name} deleted.`);
      setDraft(null);
      setDirty(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this product. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const count = (state: string) => items.filter(item => state === "draft" ? item.status === "draft" : stockState(item.stock) === state).length;
  return <div className={panel.manager}>
    <div className={local.heading}>
      <div><h1 className="dashboard-title">Shop products</h1><p className="admin-section-description">Stock goes down when an order is placed and back up when an order is cancelled.</p></div>
      <div className={local.headingActions}>
        <button type="button" className="btn-border" onClick={() => setImporting(true)}><FileUp size={18} aria-hidden="true" />Import from sheet</button>
        <button type="button" className="btn-solid" onClick={() => { setDraft({ ...emptyDraft }); setDirty(false); }}><Plus size={18} aria-hidden="true" />Add product</button>
      </div>
    </div>
    <ShopImport isOpen={importing} onClose={changed => { setImporting(false); if (changed) void load(); }} />
    {loading ? <CharterInquirySkeleton kind="boat" label="products" showHeading={false} /> : loadFailed ?
      <div className="admin-empty"><h2>Products could not be loaded</h2><p>Check your connection and try again.</p><button type="button" className="btn-border" onClick={() => void load()}>Try again</button></div> : !items.length ?
      <div className="admin-empty"><h2>No products yet</h2><p>Add your first product with a photo, price and stock. It appears in the shop as soon as it is published.</p></div> : <>
      <div className={`admin-toolbar ${panel.filters}`}>
        <label htmlFor="shop-product-search">Search products
          <input id="shop-product-search" type="search" autoComplete="off" placeholder="Name, category or SKU" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <label htmlFor="shop-product-filter">Show
          <select id="shop-product-filter" value={stockFilter} onChange={event => setStockFilter(event.target.value)}>
            <option value="all">All products ({items.length})</option>
            <option value="low">Low stock ({count("low")})</option>
            <option value="out">Out of stock ({count("out")})</option>
            <option value="draft">Drafts ({count("draft")})</option>
          </select>
        </label>
      </div>
      {visible.length ? <div className={panel.panel}><div className={styles.tableRegion} tabIndex={0} role="region" aria-label="Shop products">
        <table><thead><tr><th scope="col">Product</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col">Visibility</th><th scope="col">Actions</th></tr></thead>
          <tbody>{visible.map(item => <tr key={item.id}>
            <td><div className={local.productCell}>
              <span className={local.thumb}>{item.image_url && <Image src={item.image_url} alt="" fill sizes="48px" unoptimized />}</span>
              <span><strong>{item.name}</strong><small>{[item.category, item.sku].filter(Boolean).join(" · ") || "—"}</small></span>
            </div></td>
            <td>{formatEuro(item.price)}</td>
            <td><span className={local.stock} data-stock={stockState(item.stock)}>{item.stock <= 0 ? "Out of stock" : `${item.stock} in stock`}</span></td>
            <td><span className={styles.visibilityBadge} data-published={item.status === "published"}>{item.status === "published" ? "Published" : "Draft"}</span></td>
            <td><div className={local.actions}>
              <button type="button" className="profile-table-action-btn" aria-label={`Edit ${item.name}`} onClick={() => { setDraft(toDraft(item)); setDirty(false); }}><Pencil aria-hidden="true" /></button>
              {item.status === "published" && <a className="profile-table-action-btn" href={`/shop/${item.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.name} in the shop`}><ExternalLink aria-hidden="true" /></a>}
            </div></td>
          </tr>)}</tbody></table>
      </div></div> : <div className="admin-empty"><h2>No matching products</h2><p>Try a different search or filter.</p><button type="button" className="btn-border" onClick={() => { setQuery(""); setStockFilter("all"); }}>Clear filters</button></div>}
    </>}

    <Modal fade={false} isOpen={!!draft} toggle={close} size="lg" className={`${styles.dialog} ${panel.charterDialog}`} contentClassName={`${styles.legacy} ${panel.dialogContent}`} backdrop="static">
      {draft && <form onSubmit={save} noValidate>
        <ModalHeader toggle={busy ? undefined : close}>{draft.id ? `Edit ${draft.name || "product"}` : "Add product"}</ModalHeader>
        <ModalBody className={panel.dialogBody}>
          <fieldset className={`${styles.fields} ${panel.fields}`} disabled={!!busy}>
            <label htmlFor="shop-name">Name<input id="shop-name" required maxLength={160} value={draft.name} onChange={event => change("name", event.target.value)} /></label>
            <label htmlFor="shop-category">Category <span className={local.optional}>(optional)</span><input id="shop-category" maxLength={80} list="shop-categories" value={draft.category} onChange={event => change("category", event.target.value)} /></label>
            <datalist id="shop-categories">{[...new Set(items.map(item => item.category).filter(Boolean))].map(name => <option key={name} value={name} />)}</datalist>
            <label htmlFor="shop-price">Price incl. VAT (€)<input id="shop-price" required inputMode="decimal" placeholder="24.90" value={draft.price} onChange={event => change("price", event.target.value)} /></label>
            <label htmlFor="shop-stock">Stock<input id="shop-stock" required type="number" inputMode="numeric" min={0} step={1} value={draft.stock} onChange={event => change("stock", event.target.value)} /></label>
            <label htmlFor="shop-sku">SKU <span className={local.optional}>(optional)</span><input id="shop-sku" maxLength={60} value={draft.sku} onChange={event => change("sku", event.target.value)} /></label>
            <label htmlFor="shop-description">Description <span className={local.optional}>(optional)</span><textarea id="shop-description" rows={6} maxLength={10000} value={draft.description} onChange={event => change("description", event.target.value)} /></label>
          </fieldset>
          <div className={local.photo}>
            <PartnerImageUpload id="shop-photo" label="Product photo" hint="A square photo on a plain background works best. Required to publish." contain value={draft.image_url || null} disabled={!!busy} uploading={busy === "upload"} onUpload={file => void upload(file)} onRemove={() => change("image_url", "")} />
          </div>
          <div className={local.photo}>
            <p className={local.galleryLabel}>More photos <span className={local.optional}>(optional, up to {MAX_GALLERY})</span></p>
            <p className={local.hint}>Shown after the product photo, in this order.</p>
            <ul className={local.gallery}>
              {draft.gallery.map((url, index) => <li key={url}>
                <Image src={url} alt={`Photo ${index + 2}`} fill sizes="96px" unoptimized />
                <button type="button" aria-label={`Remove photo ${index + 2}`} disabled={!!busy} onClick={() => change("gallery", draft.gallery.filter(item => item !== url))}><X size={16} aria-hidden="true" /></button>
              </li>)}
              {draft.gallery.length < MAX_GALLERY && <li><label className={local.addPhoto} aria-disabled={!!busy || undefined}>
                <input type="file" className="visually-hidden" accept="image/jpeg,image/png,image/webp" multiple disabled={!!busy} onChange={event => { void uploadMore([...(event.target.files ?? [])]); event.target.value = ""; }} />
                <ImagePlus size={20} aria-hidden="true" />{busy === "upload" ? "Uploading…" : "Add photos"}
              </label></li>}
            </ul>
          </div>
          <label className={local.check}><input type="checkbox" checked={draft.published} onChange={event => change("published", event.target.checked)} disabled={!!busy} />Show in the shop<small>Unticked products are saved as drafts that visitors cannot see.</small></label>
        </ModalBody>
        <ModalFooter>
          {draft.id && <button type="button" className={local.delete} disabled={!!busy} onClick={() => void remove()}>{busy === "delete" ? "Deleting…" : "Delete product"}</button>}
          <button type="button" className="btn-border" disabled={!!busy} onClick={close}>Cancel</button>
          <button type="submit" className="btn-solid" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save product"}</button>
        </ModalFooter>
      </form>}
    </Modal>
  </div>;
}
