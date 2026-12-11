"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { moduleTabs } from "./module-tabs";

/** Tab bar shared by the customer, product and invoice areas. */
export function ModuleTabs({ base, label }: { base: string; label: string }) {
  const pathname = usePathname();
  const { tabs, active } = moduleTabs(base, pathname);
  return (
    <nav aria-label={`${label} sections`} className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-gray-200">
        {tabs.map((t) => (
          <li key={t.key}>
            <Link
              href={t.href}
              aria-current={t.key === active ? "page" : undefined}
              className={cn(
                "block border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
                t.key === active ? "border-brand-primary text-brand-primary" : "border-transparent text-gray-600 hover:text-brand-primary",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
