import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProductPage from "@/components/pages/shop/ProductPage";
import { getServerPublicLocale } from "@/lib/serverPublicLocale";
import { fallbackContentMetadata } from "@/lib/publicSeo";
import { PUBLIC_LOCALES, localizedPath } from "@/lib/publicLocale";
import { publicText } from "@/lib/publicText";
import { getSiteUrl } from "@/lib/siteUrl";
import { getPublishedProduct } from "@/lib/shopServer";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getServerPublicLocale();
  const product = await getPublishedProduct(slug, locale).catch(() => null);
  if (!product) return { title: publicText(locale, "Product not found"), robots: { index: false } };
  const available = PUBLIC_LOCALES.filter(value => value === "en" || Boolean(product.translations?.[value]?.name));
  return fallbackContentMetadata(locale, `/shop/${product.slug}`, product.name, product.description.slice(0, 160), available.includes(locale), product.image_url ? new URL(product.image_url, getSiteUrl()).href : undefined, available);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const locale = await getServerPublicLocale();
  const product = await getPublishedProduct(slug, locale);
  if (!product) notFound();
  const siteUrl = getSiteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description.slice(0, 500),
    ...(product.image_url ? { image: new URL(product.image_url, siteUrl).href } : {}),
    ...(product.sku ? { sku: product.sku } : {}),
    offers: {
      "@type": "Offer",
      price: Number(product.price).toFixed(2),
      priceCurrency: "EUR",
      availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${siteUrl}${localizedPath(locale, `/shop/${product.slug}`)}`,
    },
  };
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    <ProductPage product={product} locale={locale} />
  </>;
}
