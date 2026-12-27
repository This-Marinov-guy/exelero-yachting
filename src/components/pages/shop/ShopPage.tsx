import { Suspense } from "react";
import TopFilter from "@/components/commonComponents/TopFilter";
import { getServerPublicLocale } from "@/lib/serverPublicLocale";
import { publicText } from "@/lib/publicText";
import { getPublishedProducts } from "@/lib/shopServer";
import ShopCatalog from "./ShopCatalog";

export default async function ShopPage() {
  const locale = await getServerPublicLocale();
  const t = (value: string) => publicText(locale, value);
  const products = await getPublishedProducts(locale);

  return <main className="shop-page">
    <TopFilter title={t("Shop")} description={t("Deck hardware, safety gear and accessories for your yacht.")} />
    <Suspense>
      <ShopCatalog products={products} />
    </Suspense>
  </main>;
}
