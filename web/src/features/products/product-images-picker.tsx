"use client";

import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/shared/button";
import { Label } from "@/components/ui/shared/label";
import { checkLogoFile, LOGO_ACCEPT, MAX_LOGO_MB } from "@/features/customers/logo-file";
import { useObjectUrl } from "@/features/customers/logo-picker";
import { ProductImage } from "./product-image";
import { MAX_PRODUCT_IMAGES } from "./product.types";

/** What the picker holds, in display order: an image already saved on the product, or a file chosen but not uploaded yet. */
export type PickerItem = { key: string; kind: "saved"; id: string } | { key: string; kind: "new"; file: File };

let counter = 0;
export const newItem = (file: File): PickerItem => ({ key: `new-${++counter}`, kind: "new", file });
export const savedItem = (id: string): PickerItem => ({ key: `saved-${id}`, kind: "saved", id });

function NewThumb({ file }: { file: File }) {
  const url = useObjectUrl(file);
  // eslint-disable-next-line @next/next/no-img-element -- a data: address cannot go through next/image
  return url ? <img src={url} alt="New image preview" className="size-full object-contain" /> : <ImagePlus className="size-8 text-gray-400" aria-hidden="true" />;
}

interface Props {
  productId: string | null;
  items: PickerItem[];
  onChange: (items: PickerItem[]) => void;
  disabled?: boolean;
}

/** Several images for one product: add, remove and move them; the first is the cover. */
export function ProductImagesPicker({ productId, items, onChange, disabled = false }: Props) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const fileInput = useRef<HTMLInputElement>(null);
  const [problems, setProblems] = useState<string[]>([]);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // lets the same file be chosen again after a mistake
    if (files.length === 0) return;
    const room = MAX_PRODUCT_IMAGES - items.length;
    const added: PickerItem[] = [];
    const found: string[] = [];
    for (const file of files) {
      if (added.length >= room) {
        found.push(`Only ${MAX_PRODUCT_IMAGES} images fit on a product; the rest were skipped.`);
        break;
      }
      const message = await checkLogoFile(file);
      if (message) found.push(`${file.name}: ${message}`);
      else added.push(newItem(file));
    }
    setProblems(found);
    if (added.length > 0) onChange([...items, ...added]);
  }

  function move(from: number, to: number) {
    const next = items.slice();
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  }

  return (
    <div>
      <Label htmlFor={inputId}>Images (optional)</Label>
      {items.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-3" aria-label="Product images">
          {items.map((item, i) => (
            <li key={item.key} className="flex w-28 flex-col gap-1.5">
              <div className="relative flex size-28 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                {item.kind === "saved" && productId ? (
                  <ProductImage id={productId} imageId={item.id} hasImage name={`Image ${i + 1}`} className="size-full" />
                ) : item.kind === "new" ? (
                  <NewThumb file={item.file} />
                ) : null}
                {i === 0 && (
                  <span className="absolute top-1 left-1 rounded bg-brand-primary px-1.5 py-0.5 text-[10px] font-semibold text-white">Cover</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1">
                <Button type="button" variant="outline" size="icon" aria-label={`Move image ${i + 1} earlier`} disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowLeft aria-hidden="true" />
                </Button>
                <Button type="button" variant="outline" size="icon" aria-label={`Remove image ${i + 1}`} disabled={disabled} onClick={() => onChange(items.filter((x) => x.key !== item.key))}>
                  <Trash2 aria-hidden="true" />
                </Button>
                <Button type="button" variant="outline" size="icon" aria-label={`Move image ${i + 1} later`} disabled={disabled || i === items.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowRight aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-col items-start gap-2">
        <input
          ref={fileInput}
          id={inputId}
          type="file"
          accept={LOGO_ACCEPT}
          multiple
          className="sr-only"
          disabled={disabled}
          onChange={onPick}
          aria-describedby={hintId}
        />
        <Button type="button" variant="outline" disabled={disabled || items.length >= MAX_PRODUCT_IMAGES} onClick={() => fileInput.current?.click()}>
          <ImagePlus aria-hidden="true" /> {items.length === 0 ? "Add images" : "Add more images"}
        </Button>
        <p id={hintId} className="text-xs text-gray-500">
          Up to {MAX_PRODUCT_IMAGES} images (JPEG, PNG or WebP, {MAX_LOGO_MB} MB each). The first one is the cover shown in lists.
        </p>
        {problems.length > 0 && (
          <ul role="alert" className="text-sm text-red-600">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
