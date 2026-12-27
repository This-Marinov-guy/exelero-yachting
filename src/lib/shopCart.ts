"use client";

import { useSyncExternalStore } from "react";

export type CartLine = { product_id: string; quantity: number };

const KEY = "exelero-shop-cart";
const EVENT = "exelero-shop-cart";
const EMPTY: CartLine[] = [];
let cached: { raw: string | null; lines: CartLine[] } = { raw: null, lines: EMPTY };

function read(): CartLine[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage blocked: the cart lives only for this page view */ }
  if (raw === cached.raw) return cached.lines;
  let lines: CartLine[] = EMPTY;
  try {
    const parsed = JSON.parse(raw || "[]");
    if (Array.isArray(parsed)) lines = parsed.filter(line => typeof line?.product_id === "string" && Number.isInteger(line.quantity) && line.quantity > 0);
  } catch { /* corrupt value: start with an empty cart */ }
  cached = { raw, lines };
  return lines;
}

export function writeCart(lines: CartLine[]) {
  const raw = JSON.stringify(lines);
  cached = { raw, lines };
  try { localStorage.setItem(KEY, raw); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(EVENT));
}

export const CART_OPEN_EVENT = "exelero-shop-cart-open";

export function openCart() {
  window.dispatchEvent(new Event(CART_OPEN_EVENT));
}

export function addToCart(productId: string, quantity: number, max: number) {
  const lines = read();
  const current = lines.find(line => line.product_id === productId)?.quantity ?? 0;
  const next = Math.min(current + quantity, max);
  writeCart([...lines.filter(line => line.product_id !== productId), { product_id: productId, quantity: next }]);
  return next - current;
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useCart() {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
