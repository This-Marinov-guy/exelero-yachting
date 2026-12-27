"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Offcanvas, OffcanvasBody, OffcanvasHeader } from "reactstrap";
import Link from "@/components/commonComponents/LocalizedLink";
import { usePublicText } from "@/lib/usePublicText";
import { addToCart, CART_OPEN_EVENT, openCart, useCart } from "@/lib/shopCart";
import { CartItems, useCartProducts } from "./CartPage";

export function CartLink() {
  const tr = usePublicText();
  const count = useCart().reduce((sum, line) => sum + line.quantity, 0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(CART_OPEN_EVENT, show);
    return () => window.removeEventListener(CART_OPEN_EVENT, show);
  }, []);

  return <>
    <button type="button" className="shop-cart-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <ShoppingBag size={18} aria-hidden="true" />{tr("Cart")}{count > 0 && <span className="shop-cart-count">{count}</span>}
    </button>
    <Offcanvas direction="end" isOpen={open} toggle={() => setOpen(false)} className="shop-cart-drawer" backdropClassName="shop-cart-backdrop" aria-label={tr("Your cart")}>
      <OffcanvasHeader toggle={() => setOpen(false)} closeAriaLabel={tr("Close cart")}>{tr("Your cart")}</OffcanvasHeader>
      <CartDrawerBody close={() => setOpen(false)} />
    </Offcanvas>
  </>;
}

function CartDrawerBody({ close }: { close: () => void }) {
  const tr = usePublicText();
  const cart = useCartProducts();
  // Links inside the drawer navigate away, so close it with them.
  const closeOnLink = (event: MouseEvent) => (event.target as Element).closest("a") && close();

  return <OffcanvasBody onClickCapture={closeOnLink}>
    {cart.loadFailed ? <div className="shop-empty"><h2>{tr("Your cart could not be loaded")}</h2><p>{tr("Check your connection and try again. Your items are still saved in this browser.")}</p><button type="button" className="btn-solid" onClick={() => void cart.load()}>{tr("Try again")}</button></div>
      : !cart.products ? <div className="shop-cart-skeleton" aria-busy="true" aria-label={tr("Loading your cart")}><div /><div /></div>
      : !cart.rows.length ? <div className="shop-empty"><h2>{tr("Your cart is empty")}</h2><p>{tr("Browse the shop and add the items you need.")}</p><Link href="/shop" className="btn-solid">{tr("Browse the shop")}</Link></div>
      : <CartItems cart={cart}>
        <Link href="/shop/cart" className="shop-add shop-cart-drawer__checkout">{tr("Go to checkout")}</Link>
      </CartItems>}
  </OffcanvasBody>;
}

export function AddToCart({ productId, name, stock, withQuantity = false }: { productId: string; name: string; stock: number; withQuantity?: boolean }) {
  const tr = usePublicText();
  const inCart = useCart().find(line => line.product_id === productId)?.quantity ?? 0;
  const [quantity, setQuantity] = useState(1);
  const left = stock - inCart;

  if (stock <= 0) return <button type="button" className="shop-add" disabled>{tr("Out of stock")}</button>;

  function add() {
    if (left <= 0) {
      toast.info(tr("All available stock is already in your cart."), { action: { label: tr("View cart"), onClick: openCart } });
      return;
    }
    addToCart(productId, Math.min(quantity, left), stock);
    setQuantity(1);
    openCart();
  }

  return <div className="shop-add-row">
    {withQuantity && <div className="shop-quantity" role="group" aria-label={tr("Quantity")}>
      <button type="button" aria-label={tr("Decrease quantity")} disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)}><Minus size={16} aria-hidden="true" /></button>
      <output aria-live="polite">{quantity}</output>
      <button type="button" aria-label={tr("Increase quantity")} disabled={quantity >= Math.max(left, 1)} onClick={() => setQuantity(quantity + 1)}><Plus size={16} aria-hidden="true" /></button>
    </div>}
    <button type="button" className="shop-add" onClick={add} aria-label={`${tr("Add to cart")}: ${name}`}>{tr("Add to cart")}</button>
  </div>;
}
