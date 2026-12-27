"use client";

import { useState } from "react";
import Image from "next/image";
import { usePublicText } from "@/lib/usePublicText";

export default function ProductGallery({ photos, name }: { photos: string[]; name: string }) {
  const tr = usePublicText();
  const [active, setActive] = useState(0);
  if (!photos.length) return <div className="shop-product__media" />;

  return <div className="shop-product__gallery">
    <div className="shop-product__media">
      <Image src={photos[active]} alt={name} fill priority={active === 0} sizes="(max-width: 900px) 100vw, 50vw" quality={82} />
    </div>
    {photos.length > 1 && <ul className="shop-product__thumbs" aria-label={tr("Photos")}>
      {photos.map((url, index) => <li key={url}>
        <button type="button" aria-label={`${tr("Photo")} ${index + 1} / ${photos.length}`} aria-pressed={active === index} onClick={() => setActive(index)}>
          <Image src={url} alt="" fill sizes="80px" quality={72} />
        </button>
      </li>)}
    </ul>}
  </div>;
}
