import { ArrowLeft } from "lucide-react";
import Link from "@/components/commonComponents/LocalizedLink";
import { publicText } from "@/lib/publicText";
import type { PublicLocale } from "@/lib/publicLocale";
import { formatEuro, type ShopProduct } from "@/lib/shop";
import StockBadge from "./StockBadge";
import ProductGallery from "./ProductGallery";
import { AddToCart, CartLink } from "./ShopControls";

export default function ProductPage({ product, locale }: { product: ShopProduct; locale: PublicLocale }) {
  const t = (value: string) => publicText(locale, value);
  return <main className="shop-page shop-product-page container">
    <div className="shop-toolbar">
      <Link href="/shop" className="shop-back"><ArrowLeft size={18} aria-hidden="true" />{t("Back to shop")}</Link>
      <CartLink />
    </div>
    <article className="shop-product">
      <ProductGallery photos={[product.image_url, ...(product.gallery ?? [])].filter(Boolean)} name={product.name} />
      <div className="shop-product__info">
        {product.category && <p className="shop-product__category">{product.category}</p>}
        <h1>{product.name}</h1>
        <p className="shop-product__price">{formatEuro(product.price, locale)} <small>{t("incl. VAT")}</small></p>
        <StockBadge stock={product.stock} t={t} />
        <AddToCart productId={product.id} name={product.name} stock={product.stock} withQuantity />
        <p className="shop-payment-note">{t("No online payment: send your order and we will email you an invoice with payment details.")}</p>
        {product.description && <div className="shop-product__description">
          {product.description.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </div>}
        {product.sku && <p className="shop-product__sku">{t("SKU")}: {product.sku}</p>}
      </div>
    </article>
  </main>;
}
