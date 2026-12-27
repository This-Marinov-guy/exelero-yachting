import type { Metadata } from "next";
import ShopPage from "@/components/pages/shop/ShopPage";
import { getServerPublicLocale } from "@/lib/serverPublicLocale";
import { publicPageMetadata } from "@/lib/publicSeo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata(await getServerPublicLocale(), "/shop", "Shop", "Deck hardware, safety gear and accessories for your yacht, ordered from Exelero Yachting.");
}

export default function Page() {
  return <ShopPage />;
}
