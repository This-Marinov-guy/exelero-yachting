"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, RotateCw } from "lucide-react";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "reactstrap";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabaseClient";
import { formatAccountDate } from "@/lib/utils";
import { formatEuro, orderReference, SHOP_ORDER_STATUSES, type ShopOrder, type ShopOrderStatus } from "@/lib/shop";
import { useUnsavedChanges } from "../useUnsavedChanges";
import CharterInquirySkeleton from "../profile/CharterInquirySkeleton";
import styles from "../AdminShell.module.scss";
import panel from "../profile/CharterInquiries.module.scss";
import local from "./Shop.module.scss";

const STATUS_LABELS: Record<ShopOrderStatus, string> = { new: "New", confirmed: "Invoice sent", shipped: "Shipped", completed: "Completed", cancelled: "Cancelled" };
// Maps onto the existing status badge colours in AdminShell.
const BADGE: Record<ShopOrderStatus, string> = { new: "new", confirmed: "pending", shipped: "pending", completed: "completed", cancelled: "rejected" };
const emailPending = (order: ShopOrder) => !order.customer_notified_at || !order.team_notified_at;

export default function ShopOrders() {
  const [items, setItems] = useState<ShopOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("open");
  const [selected, setSelected] = useState<ShopOrder | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [limit, setLimit] = useState(25);
  useUnsavedChanges(dirty || !!busy);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const { data, error } = await getSupabaseBrowserClient().from("shop_orders").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      setItems(data as ShopOrder[]);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter(item => (statusFilter === "all" || (statusFilter === "open" ? ["new", "confirmed", "shipped"].includes(item.status) : item.status === statusFilter))
      && (!term || [orderReference(item.order_number), item.name, item.email, item.company_name, item.company_vat, ...item.items.map(line => line.name)].some(value => String(value ?? "").toLowerCase().includes(term))));
  }, [items, query, statusFilter]);

  function close() {
    if (busy || (dirty && !window.confirm("Discard unsaved order changes?"))) return;
    setSelected(null);
    setDirty(false);
  }

  async function save() {
    if (!selected || busy) return;
    const internalNote = selected.internal_note?.trim() || null;
    if (internalNote && internalNote.length > 5000) return void toast.error("Keep the internal note within 5,000 characters.");
    setBusy(selected.id);
    try {
      const { data, error } = await getSupabaseBrowserClient().from("shop_orders")
        .update({ status: selected.status, internal_note: internalNote }).eq("id", selected.id).select("*").single();
      if (error) throw new Error(error.message.includes("stock") ? "There is not enough stock to reopen this order. Restock the products first." : "Could not save this order. Your changes are still here; try again.");
      const saved = data as ShopOrder;
      setItems(current => current.map(item => item.id === saved.id ? saved : item));
      setSelected(null);
      setDirty(false);
      toast.success(`${orderReference(saved.order_number)} saved as ${STATUS_LABELS[saved.status].toLowerCase()}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this order. Your changes are still here; try again.");
    } finally {
      setBusy(null);
    }
  }

  async function retry(order: ShopOrder) {
    if (busy) return;
    setBusy(order.id);
    try {
      const response = await fetch(`/api/admin/shop/orders/${order.id}/notify`, { method: "POST" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Email is still unavailable. The order remains saved.");
      toast.success("Order emails sent.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Email is still unavailable. The order remains saved.");
    } finally {
      setBusy(null);
    }
  }

  const original = selected && items.find(item => item.id === selected.id);
  const pageItems = visible.slice(0, limit);
  return <div className={panel.manager}>
    <h1 className="dashboard-title">Shop orders</h1>
    <p className="admin-section-description">Send each new order an invoice with payment details by email, then move it through the statuses below.</p>
    {loading ? <CharterInquirySkeleton kind="boat" label="orders" showHeading={false} /> : loadFailed ?
      <div className="admin-empty"><h2>Orders could not be loaded</h2><p>Check your connection and try again.</p><button type="button" className="btn-border" onClick={() => void load()}>Try again</button></div> : <>
      <div className={`admin-toolbar ${panel.filters}`}>
        <label htmlFor="shop-order-search">Search orders
          <input id="shop-order-search" type="search" autoComplete="off" placeholder="Order number, name, email, company or product" value={query} onChange={event => { setQuery(event.target.value); setLimit(25); }} />
        </label>
        <label htmlFor="shop-order-status">Status
          <select id="shop-order-status" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setLimit(25); }}>
            <option value="open">Open ({items.filter(item => ["new", "confirmed", "shipped"].includes(item.status)).length})</option>
            {SHOP_ORDER_STATUSES.map(status => <option key={status} value={status}>{STATUS_LABELS[status]} ({items.filter(item => item.status === status).length})</option>)}
            <option value="all">All orders ({items.length})</option>
          </select>
        </label>
      </div>
      {visible.length ? <div className={panel.panel}>
        <div className={styles.tableRegion} tabIndex={0} role="region" aria-label="Shop orders">
          <table><thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Items</th><th scope="col">Total</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>{pageItems.map(item => <tr key={item.id}>
              <td><strong>{orderReference(item.order_number)}</strong><small>{formatAccountDate(item.created_at)}</small></td>
              <td><strong>{item.name}</strong><small>{item.company_name || item.email}</small></td>
              <td className={local.items}>{item.items.map(line => `${line.quantity} × ${line.name}`).join(", ")}</td>
              <td>{formatEuro(item.total)}</td>
              <td><span className={styles.status} data-status={BADGE[item.status]}>{STATUS_LABELS[item.status]}</span>{emailPending(item) && <small className={local.warning}>Email pending</small>}</td>
              <td><div className={local.actions}>
                <button type="button" className="profile-table-action-btn" disabled={!!busy} aria-label={`Open order ${orderReference(item.order_number)}`} onClick={() => { setSelected({ ...item }); setDirty(false); }}><Eye aria-hidden="true" /></button>
                {emailPending(item) && <button type="button" className="btn-border" disabled={!!busy} onClick={() => void retry(item)}><RotateCw size={16} aria-hidden="true" />{busy === item.id ? "Sending…" : "Retry email"}</button>}
              </div></td>
            </tr>)}</tbody></table>
        </div>
        <div className={`${styles.listFooter} ${panel.listFooter}`}><span>Showing {Math.min(limit, visible.length)} of {visible.length} orders</span>{limit < visible.length && <button type="button" className="btn-border" onClick={() => setLimit(limit + 25)}>Show more</button>}</div>
      </div> : <div className="admin-empty">{items.length
        ? <><h2>No matching orders</h2><p>Try a different search or status.</p><button type="button" className="btn-border" onClick={() => { setQuery(""); setStatusFilter("all"); }}>Show all orders</button></>
        : <><h2>No orders yet</h2><p>Orders placed in the shop appear here, and you receive an email for each one.</p></>}</div>}
    </>}

    <Modal fade={false} isOpen={!!selected} toggle={close} size="lg" className={`${styles.dialog} ${panel.charterDialog}`} contentClassName={`${styles.legacy} ${panel.dialogContent}`} backdrop="static">
      <ModalHeader toggle={busy ? undefined : close}>{selected ? `Order ${orderReference(selected.order_number)} · ${selected.name}` : "Order"}</ModalHeader>
      <ModalBody className={panel.dialogBody}>{selected && <>
        <section className={`${styles.detailGroup} ${panel.detailPanel}`}><h2>Items</h2>
          <table className={local.lines}><tbody>
            {selected.items.map(line => <tr key={line.product_id}><td>{line.name}{line.sku && <small>{line.sku}</small>}</td><td>{line.quantity} × {formatEuro(line.price)}</td><td>{formatEuro(line.price * line.quantity)}</td></tr>)}
            <tr><th scope="row" colSpan={2}>Total incl. VAT</th><td><strong>{formatEuro(selected.total)}</strong></td></tr>
          </tbody></table>
        </section>
        <section className={`${styles.detailGroup} ${panel.detailPanel}`}><h2>Customer</h2><dl>
          <div><dt>Name</dt><dd>{selected.name}</dd></div>
          <div><dt>Email</dt><dd><a href={`mailto:${selected.email}?subject=${encodeURIComponent(`Exelero Yachting order ${orderReference(selected.order_number)}`)}`}>{selected.email}</a></dd></div>
          <div><dt>Phone</dt><dd><a href={`tel:${selected.phone}`}>{selected.phone}</a></dd></div>
          <div><dt>Delivery address</dt><dd>{`${selected.address}\n${selected.postal_code} ${selected.city}\n${selected.country}`}</dd></div>
          {selected.company_name && <div><dt>Invoice to</dt><dd>{[selected.company_name, selected.company_vat, selected.company_address].filter(Boolean).join("\n")}</dd></div>}
          <div><dt>Note</dt><dd>{selected.note || "—"}</dd></div>
          <div><dt>Received</dt><dd>{new Date(selected.created_at).toLocaleString("en-GB")}</dd></div>
          <div><dt>Emails</dt><dd>{emailPending(selected) ? `Pending: ${[!selected.customer_notified_at && "customer confirmation", !selected.team_notified_at && "team notification"].filter(Boolean).join(" and ")}` : "Customer confirmation and team notification sent"}</dd></div>
        </dl></section>
        <section className={`${styles.detailGroup} ${panel.detailPanel}`}><h2>Follow-up</h2>
          <fieldset className={`${styles.fields} ${panel.fields} ${local.workflow}`} disabled={!!busy}>
            <label htmlFor="shop-order-status-edit">Status
              <select id="shop-order-status-edit" value={selected.status} onChange={event => { setSelected({ ...selected, status: event.target.value as ShopOrderStatus }); setDirty(true); }}>
                {SHOP_ORDER_STATUSES.map(status => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
              </select>
            </label>
            <label htmlFor="shop-order-note">Internal note (optional)
              <textarea id="shop-order-note" rows={4} maxLength={5000} value={selected.internal_note || ""} onChange={event => { setSelected({ ...selected, internal_note: event.target.value }); setDirty(true); }} />
            </label>
            <p className={local.hint}>{selected.status === "cancelled" && original?.status !== "cancelled"
              ? "Saving returns these items to stock."
              : original?.status === "cancelled" && selected.status !== "cancelled"
                ? "Saving reserves these items from stock again."
                : "Status changes are not emailed to the customer. Only account users see the internal note."}</p>
          </fieldset>
        </section>
      </>}</ModalBody>
      <ModalFooter>
        {selected && emailPending(selected) && <button type="button" className="btn-border" disabled={!!busy} onClick={() => void retry(selected)}>{busy === selected.id && !dirty ? "Sending…" : "Retry email"}</button>}
        <button type="button" className="btn-border" disabled={!!busy} onClick={close}>{dirty ? "Cancel" : "Close"}</button>
        <button type="button" className="btn-solid" disabled={!!busy || !dirty} onClick={() => void save()}>{busy && dirty ? "Saving…" : "Save changes"}</button>
      </ModalFooter>
    </Modal>
  </div>;
}
