"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/shared/input";
import { createCustomersApi } from "@/lib/api/customers";
import { createUsersApi, type UserRow } from "@/lib/api/users";
import { useAuth } from "@/lib/auth/use-auth";
import type { CustomerListItem } from "../customers/customer.types";
import type { FilterField } from "./report-config";
import type { FilterValues } from "./report-query";

const SELECT = "mt-1 h-10 w-full rounded-lg border border-input bg-white px-2 text-sm";

/** Search box plus a list of the matching customers (the first 50 by name). */
function CustomerPicker({ field, value, onChange }: { field: FilterField; value: string; onChange: (id: string) => void }) {
  const { client } = useAuth();
  const api = useMemo(() => createCustomersApi(client), [client]);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [items, setItems] = useState<CustomerListItem[]>([]);
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let current = true;
    const search = `?pageSize=50&sort=name${debounced ? `&q=${encodeURIComponent(debounced)}` : ""}`;
    api
      .list(search)
      .then((page) => {
        if (!current) return;
        setItems(page.items);
        setFailed(false);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [api, debounced]);

  const options = chosen && !items.some((c) => c.id === chosen.id) ? [chosen, ...items] : items;
  return (
    <div className="text-sm text-gray-700">
      <label>
        {field.label}
        <Input className="mt-1 h-10" value={q} maxLength={100} placeholder="Search customers" aria-label="Search customers" onChange={(e) => setQ(e.target.value)} />
      </label>
      <select
        className={SELECT}
        aria-label={field.label}
        value={value}
        onChange={(e) => {
          const c = options.find((o) => o.id === e.target.value);
          setChosen(c ? { id: c.id, name: c.name } : null);
          onChange(e.target.value);
        }}
      >
        <option value="">{failed ? "Could not load customers" : "Choose a customer…"}</option>
        {options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Everyone who has an account, for the audit trail. */
function UserPicker({ field, value, onChange }: { field: FilterField; value: string; onChange: (id: string) => void }) {
  const { client } = useAuth();
  const api = useMemo(() => createUsersApi(client), [client]);
  const [users, setUsers] = useState<UserRow[]>([]);

  useEffect(() => {
    let current = true;
    api
      .list()
      .then((rows) => current && setUsers(rows))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api]);

  return (
    <label className="text-sm text-gray-700">
      {field.label}
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All</option>
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.fullName} ({u.username})
          </option>
        ))}
      </select>
    </label>
  );
}

/** The filter controls of a report: one control per field of its definition. */
export function ReportFilters({ fields, values, onChange }: { fields: FilterField[]; values: FilterValues; onChange: (key: string, value: string) => void }) {
  return (
    <div className="mt-4 grid gap-3 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
      {fields.map((f) => {
        const value = values[f.key] ?? "";
        if (f.kind === "customer") return <CustomerPicker key={f.key} field={f} value={value} onChange={(v) => onChange(f.key, v)} />;
        if (f.kind === "user") return <UserPicker key={f.key} field={f} value={value} onChange={(v) => onChange(f.key, v)} />;
        if (f.kind === "select") {
          return (
            <label key={f.key} className="text-sm text-gray-700">
              {f.label}
              <select className={SELECT} value={value} onChange={(e) => onChange(f.key, e.target.value)}>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          );
        }
        if (f.kind === "date") {
          return (
            <label key={f.key} className="text-sm text-gray-700">
              {f.label}
              <Input
                type="date"
                className="mt-1 h-10"
                value={value}
                max={f.key === "from" ? values.to || undefined : undefined}
                min={f.key === "to" ? values.from || undefined : undefined}
                onChange={(e) => onChange(f.key, e.target.value)}
              />
            </label>
          );
        }
        return (
          <label key={f.key} className="text-sm text-gray-700">
            {f.label}
            <Input className="mt-1 h-10" value={value} maxLength={100} onChange={(e) => onChange(f.key, e.target.value)} />
          </label>
        );
      })}
    </div>
  );
}
