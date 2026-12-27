import { LOW_STOCK } from "@/lib/shop";

export default function StockBadge({ stock, t }: { stock: number; t: (value: string) => string }) {
  if (stock <= 0) return <span className="shop-stock" data-stock="out">{t("Out of stock")}</span>;
  if (stock <= LOW_STOCK) return <span className="shop-stock" data-stock="low">{t("Only {count} left").replace("{count}", String(stock))}</span>;
  return <span className="shop-stock" data-stock="in">{t("In stock")}</span>;
}
