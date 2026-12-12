"use client";

import { Package } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Spinner } from "@/components/ui/shared/spinner";
import { createProductsApi } from "@/lib/api/products";
import { useAuth } from "@/lib/auth/use-auth";
import { useObjectUrl } from "@/features/customers/logo-picker";

type Loaded = { id: string; blob: Blob | null };

/**
 * The product's image. The endpoint needs the access token, so the image is fetched with the API
 * client; while loading a spinner shows, and a missing or broken image shows a neutral placeholder.
 */
export function ProductImage({
  id,
  imageId,
  hasImage,
  name,
  className = "size-40",
}: {
  id: string;
  /** A specific image of the product; without it the cover (first) image is shown. */
  imageId?: string;
  hasImage: boolean;
  name: string;
  className?: string;
}) {
  const { client } = useAuth();
  const api = useMemo(() => createProductsApi(client), [client]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [broken, setBroken] = useState<string | null>(null);

  useEffect(() => {
    if (!hasImage) return;
    let current = true;
    const key = imageId ?? id;
    (imageId ? api.getImageBlob(id, imageId) : api.getCoverBlob(id))
      .then((blob) => current && setLoaded({ id: key, blob }))
      .catch(() => current && setLoaded({ id: key, blob: null }));
    return () => {
      current = false;
    };
  }, [api, id, imageId, hasImage]);

  const answered = loaded?.id === (imageId ?? id) ? loaded : null;
  const url = useObjectUrl(answered?.blob ?? null);
  const loading = hasImage && !answered;
  const showImage = !!url && broken !== url;

  return (
    <div
      className={`flex ${className} shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-50 text-gray-400`}
      aria-busy={loading}
    >
      {loading ? (
        <span className="text-brand-primary">
          <Spinner label="Loading image…" />
        </span>
      ) : showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data: address cannot go through next/image
        <img src={url} alt={`${name} image`} className="size-full object-contain" onError={() => setBroken(url)} />
      ) : (
        <Package className="size-12" aria-label="No image" role="img" />
      )}
    </div>
  );
}
