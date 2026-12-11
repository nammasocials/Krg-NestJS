export type ModuleTab = { key: "overview" | "list" | "add" | "view" | "edit"; label: string; href: string };

/**
 * The tabs of a module (customer / product / invoice) for the current address.
 * Overview, List and Add are always there; View and Edit appear only while a record is open.
 */
export function moduleTabs(base: string, pathname: string): { tabs: ModuleTab[]; active: ModuleTab["key"] | null } {
  const rest = pathname.replace(/\/+$/, "").slice(base.length).split("/").filter(Boolean);
  const first = rest[0];
  const id = first && first !== "list" && first !== "new" ? first : null;

  const tabs: ModuleTab[] = [
    { key: "overview", label: "Overview", href: base },
    { key: "list", label: "List", href: `${base}/list` },
    { key: "add", label: "Add", href: `${base}/new` },
  ];
  if (id) {
    tabs.push({ key: "view", label: "View", href: `${base}/${id}` });
    tabs.push({ key: "edit", label: "Edit", href: `${base}/${id}/edit` });
  }

  let active: ModuleTab["key"] | null = null;
  if (!first) active = "overview";
  else if (first === "list") active = "list";
  else if (first === "new") active = "add";
  else if (rest[1] === "edit") active = "edit";
  else active = "view";
  return { tabs, active };
}
