import Link from "next/link";
import { formatRupees, formatStock } from "./format";
import { ProductImage } from "./product-image";
import type { ProductListItem } from "./product.types";
import { StatusBadge } from "./status-badge";

/** Grid layout: the image, name, price and stock only. */
export function ProductGrid({ items }: { items: ProductListItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 p-3 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((p) => (
        <li key={p.id}>
          <Link
            href={`/product/${p.id}`}
            aria-label={`View ${p.name}`}
            className={`flex h-full items-center gap-3 rounded-lg border border-gray-200 p-3 outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-ring ${p.isActive ? "bg-white" : "bg-gray-50"}`}
          >
            <ProductImage id={p.id} hasImage={p.hasImage} name={p.name} className="size-16" />
            <span className="min-w-0">
              <span className="block font-semibold break-words text-gray-900">{p.name}</span>
              <span className="block text-sm text-gray-600">{formatRupees(p.unitPrice)} · {formatStock(p.stock.qtyOnHand)}</span>
              <span className="mt-1 block"><StatusBadge active={p.isActive} /></span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
