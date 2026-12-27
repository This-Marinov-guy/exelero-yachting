import Image from "next/image";
import Link from "@/components/commonComponents/LocalizedLink";
import { Container } from "reactstrap";
import { ArrowRight } from "lucide-react";
import { getServerPublicLocale } from "@/lib/serverPublicLocale";
import { publicText } from "@/lib/publicText";
import { getPublishedProducts } from "@/lib/shopServer";
import { formatEuro } from "@/lib/shop";

export default async function HomeShopPreview() {
  const locale = await getServerPublicLocale();
  const t = (value: string) => publicText(locale, value);
  const products = await getPublishedProducts(locale, 4);
  if (!products.length) return null;

  return <section className="exelero-boat-preview exelero-shop-preview section-b-space">
    <Container>
      <div className="boat-preview-header" data-aos="fade-up" data-aos-duration={500}>
        <h2 className="boat-preview-title">{t("Yacht accessories shop")}</h2>
        <Link href="/shop" className="boat-preview-all">{t("Visit the shop")} <ArrowRight size={16} /></Link>
      </div>
      <ul className="shop-grid">
        {products.map(product => <li key={product.id} className="shop-card">
          <Link href={`/shop/${product.slug}`} className="shop-card__link">
            <div className="shop-card__media">
              {product.image_url && <Image src={product.image_url} alt="" fill sizes="(max-width: 600px) 50vw, 25vw" quality={72} />}
            </div>
            <h3>{product.name}</h3>
          </Link>
          <div className="shop-card__meta"><strong>{formatEuro(product.price, locale)}</strong></div>
        </li>)}
      </ul>
    </Container>
  </section>;
}
