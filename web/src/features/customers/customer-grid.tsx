import Link from "next/link";
import { CustomerLogo } from "./customer-logo";
import type { CustomerListItem } from "./customer.types";
import { stateName } from "./state-names";

/** Grid layout: the logo, name and city only; the full row is on the table and the View tab. */
export function CustomerGrid({ items }: { items: CustomerListItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 p-3 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((c) => (
        <li key={c.id}>
          <Link
            href={`/customer/${c.id}`}
            aria-label={`View ${c.name}`}
            className="flex h-full items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CustomerLogo id={c.id} hasLogo={c.hasLogo} name={c.name} className="size-16" />
            <span className="min-w-0">
              <span className="block font-semibold break-words text-gray-900">{c.name}</span>
              <span className="block text-sm text-gray-600">{c.address.city}, {stateName(c.stateCode)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
