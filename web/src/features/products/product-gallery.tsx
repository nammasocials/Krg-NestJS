"use client";

import { useEffect, useMemo, useState } from "react";
import { createProductsApi } from "@/lib/api/products";
import { useAuth } from "@/lib/auth/use-auth";
import { ProductImage } from "./product-image";
import type { ProductImageInfo } from "./product.types";

type Loaded = { id: string; images: ProductImageInfo[] };

/** All images of a product: a large one with a row of small ones to pick from. The first is the cover. */
export function ProductGallery({ id, name }: { id: string; name: string }) {
  const { client } = useAuth();
  const api = useMemo(() => createProductsApi(client), [client]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .listImages(id)
      .then((images) => current && setLoaded({ id, images }))
      .catch(() => current && setLoaded({ id, images: [] }));
    return () => {
      current = false;
    };
  }, [api, id]);

  const images = loaded?.id === id ? loaded.images : [];
  const shown = images.find((i) => i.id === picked) ?? images[0];

  return (
    <div className="flex shrink-0 flex-col gap-2">
      <ProductImage id={id} imageId={shown?.id} hasImage={!!shown} name={name} />
      {images.length > 1 && (
        <ul className="flex max-w-40 flex-wrap gap-1.5" aria-label="Product images">
          {images.map((img, n) => (
            <li key={img.id}>
              <button
                type="button"
                onClick={() => setPicked(img.id)}
                aria-label={`Show image ${n + 1} of ${images.length}`}
                aria-current={img.id === shown?.id}
                className={`rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${img.id === shown?.id ? "ring-2 ring-brand-primary" : ""}`}
              >
                <ProductImage id={id} imageId={img.id} hasImage name={`${name} ${n + 1}`} className="size-10" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
