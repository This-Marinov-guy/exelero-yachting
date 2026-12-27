"use client";

import { useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ArrowUpDown, Check, X } from "lucide-react";
import { AccordionBody, AccordionHeader, AccordionItem, Button, Col, Input, Label, Offcanvas, OffcanvasBody, OffcanvasHeader, Row, UncontrolledAccordion } from "reactstrap";
import Link from "@/components/commonComponents/LocalizedLink";
import { usePublicLocale } from "@/app/i18n/i18n-context";
import { usePublicText } from "@/lib/usePublicText";
import { formatEuro, type ShopProduct } from "@/lib/shop";
import StockBadge from "./StockBadge";
import { AddToCart, CartLink } from "./ShopControls";

const SORTS = ["Price (Low to High)", "Price (High to Low)", "Alphabetical A-Z", "Alphabetical Z-A"];

// Filters live in the URL, like the brokerage filters, so a filtered list can be shared and survives back/forward.
function setParams(change: (params: URLSearchParams) => void, replace = false) {
  const params = new URLSearchParams(window.location.search);
  change(params);
  window.history[replace ? "replaceState" : "pushState"](null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
}

export default function ShopCatalog({ products }: { products: ShopProduct[] }) {
  const tr = usePublicText();
  const locale = usePublicLocale();
  const searchParams = new URLSearchParams(useSearchParams()?.toString());
  const [filtersOpen, setFiltersOpen] = useState(false);

  const categories = [...new Set(products.map(product => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale));
  const selected = (searchParams.get("category") ?? "").split(",").filter(name => categories.includes(name));
  const [min, max] = (searchParams.get("price") ?? "").split("-");
  const minPrice = min ? Number(min) : NaN, maxPrice = max ? Number(max) : NaN;
  const inStockOnly = searchParams.get("stock") === "in";
  const sort = SORTS.includes(searchParams.get("sort") ?? "") ? searchParams.get("sort")! : null;

  const visible = products
    .filter(product => (!selected.length || selected.includes(product.category))
      && (Number.isNaN(minPrice) || product.price >= minPrice)
      && (Number.isNaN(maxPrice) || product.price <= maxPrice)
      && (!inStockOnly || product.stock > 0))
    .sort((a, b) => sort === "Price (Low to High)" ? a.price - b.price
      : sort === "Price (High to Low)" ? b.price - a.price
      : sort === "Alphabetical A-Z" ? a.name.localeCompare(b.name, locale)
      : sort === "Alphabetical Z-A" ? b.name.localeCompare(a.name, locale)
      : 0);
  const filtered = selected.length > 0 || !Number.isNaN(minPrice) || !Number.isNaN(maxPrice) || inStockOnly;

  const toggleCategory = (name: string, checked: boolean) => setParams(params => {
    const next = checked ? [...selected, name] : selected.filter(item => item !== name);
    if (next.length) params.set("category", next.join(","));
    else params.delete("category");
  });
  const setPrice = (field: "min" | "max", value: string) => setParams(params => {
    const range = field === "min" ? [value, max ?? ""] : [min ?? "", value];
    if (range[0] || range[1]) params.set("price", range.join("-"));
    else params.delete("price");
  }, true);

  const sidebar = <div className="property-sidebar">
    <UncontrolledAccordion defaultOpen={["category", "price", "stock"]} stayOpen toggle={() => undefined}>
      {categories.length > 1 && <AccordionItem>
        <AccordionHeader targetId="category">{tr("Categories")}</AccordionHeader>
        <AccordionBody accordionId="category">
          <div className="sidebar-choose-list categories-list">
            {categories.map(name => <div className="main-choose-item" key={name}>
              <div className="choose-item">
                <Input type="checkbox" id={`shop-category-${name}`} checked={selected.includes(name)} onChange={event => toggleCategory(name, event.target.checked)} />
                <Label htmlFor={`shop-category-${name}`} className="label-flex"><span>{name} ({products.filter(product => product.category === name).length})</span></Label>
              </div>
            </div>)}
          </div>
        </AccordionBody>
      </AccordionItem>}
      <AccordionItem>
        <AccordionHeader targetId="price">{tr("Price Range")}</AccordionHeader>
        <AccordionBody accordionId="price">
          <div className="main-number">
            <div className="input-number range-number"><Input type="number" min={0} inputMode="decimal" aria-label={`${tr("Price Range")}: ${tr("Min")}`} placeholder={`${tr("Min")} €`} value={min ?? ""} onChange={event => setPrice("min", event.target.value)} /></div>
            -
            <div className="input-number range-number"><Input type="number" min={0} inputMode="decimal" aria-label={`${tr("Price Range")}: ${tr("Max")}`} placeholder={`${tr("Max")} €`} value={max ?? ""} onChange={event => setPrice("max", event.target.value)} /></div>
          </div>
        </AccordionBody>
      </AccordionItem>
      <AccordionItem>
        <AccordionHeader targetId="stock">{tr("Availability")}</AccordionHeader>
        <AccordionBody accordionId="stock">
          <div className="sidebar-choose-list categories-list">
            <div className="main-choose-item"><div className="choose-item">
              <Input type="checkbox" id="shop-in-stock" checked={inStockOnly} onChange={event => setParams(params => { if (event.target.checked) params.set("stock", "in"); else params.delete("stock"); })} />
              <Label htmlFor="shop-in-stock" className="label-flex"><span>{tr("In stock only")}</span></Label>
            </div></div>
          </div>
        </AccordionBody>
      </AccordionItem>
    </UncontrolledAccordion>
  </div>;

  return <section className="shop-catalog container" aria-label={tr("Products")}>
    <p className="shop-payment-note">{tr("No online payment: send your order and we will email you an invoice with payment details.")}</p>
    <Row>
      <Col xl={3} className="filter-sidebar">{sidebar}</Col>
      <div className="col-xl-9">
        <div className="top-panel">
          <h4>{visible.length} {tr("results")}</h4>
          <div className="category-filter d-flex justify-content-between align-items-center gap-2">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger className="shop-sort-trigger" aria-label={sort ? `${tr("Sort By")}: ${tr(sort)}` : tr("Sort By")} title={sort ? tr(sort) : tr("Sort By")}>
                <ArrowUpDown size={18} aria-hidden="true" />
                {sort && <span className="shop-sort-dot" aria-hidden="true" />}
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="shop-sort-menu" align="end" sideOffset={8}>
                  <DropdownMenu.Label className="shop-sort-label">{tr("Sort By")}</DropdownMenu.Label>
                  <DropdownMenu.RadioGroup value={sort ?? ""} onValueChange={item => setParams(params => params.set("sort", item))}>
                    {SORTS.map(item => <DropdownMenu.RadioItem key={item} value={item} className="shop-sort-item">
                      {tr(item)}
                      <DropdownMenu.ItemIndicator className="shop-sort-check"><Check size={16} aria-hidden="true" /></DropdownMenu.ItemIndicator>
                    </DropdownMenu.RadioItem>)}
                  </DropdownMenu.RadioGroup>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <button type="button" className="btn-solid filter-btn" onClick={() => setFiltersOpen(true)}>{tr("Filter")}</button>
            <CartLink />
          </div>
        </div>
        {visible.length ? <ul className="shop-grid">
          {visible.map(product => <li key={product.id} className="shop-card">
            <Link href={`/shop/${product.slug}`} className="shop-card__link">
              <div className="shop-card__media">
                {product.image_url && <Image src={product.image_url} alt="" fill sizes="(max-width: 600px) 50vw, (max-width: 1199px) 33vw, 25vw" quality={72} />}
              </div>
              <h2>{product.name}</h2>
            </Link>
            <div className="shop-card__meta">
              <strong>{formatEuro(product.price, locale)}</strong>
              <StockBadge stock={product.stock} t={tr} />
            </div>
            <AddToCart productId={product.id} name={product.name} stock={product.stock} />
          </li>)}
        </ul> : filtered ? <div className="shop-empty">
          <h2>{tr("No products match these filters")}</h2>
          <button type="button" className="btn-solid" onClick={() => setParams(params => ["category", "price", "stock"].forEach(key => params.delete(key)))}>{tr("Clear filters")}</button>
        </div> : <div className="shop-empty">
          <h2>{tr("New products are on their way")}</h2>
          <p>{tr("Our shop is being stocked. Contact us if you are looking for a specific part or accessory.")}</p>
          <Link href="/contact" className="btn-solid">{tr("Contact our team")}</Link>
        </div>}
      </div>
    </Row>
    <Offcanvas fade direction="start" isOpen={filtersOpen} toggle={() => setFiltersOpen(false)}>
      <OffcanvasHeader>
        {tr("Filters")}
        <Button className="close-btn" aria-label={tr("Close")} onClick={() => setFiltersOpen(false)}><X className="h-4 w-4" /></Button>
      </OffcanvasHeader>
      <OffcanvasBody>{sidebar}</OffcanvasBody>
    </Offcanvas>
  </section>;
}
