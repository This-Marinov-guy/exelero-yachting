import type { Metadata } from "next";
import CartPage from "@/components/pages/shop/CartPage";
import { getServerPublicLocale } from "@/lib/serverPublicLocale";
import { publicPageMetadata } from "@/lib/publicSeo";

export async function generateMetadata(): Promise<Metadata> {
  return { ...publicPageMetadata(await getServerPublicLocale(), "/shop/cart", "Your cart", "Review your items and send your order request."), robots: { index: false, follow: true } };
}

export default function Page() {
  return <CartPage />;
}
