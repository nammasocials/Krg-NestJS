import { ModuleTabs } from "@/components/layout/module/module-tab-bar";

export default function InvoicesLayout({ children }: LayoutProps<"/invoice">) {
  return (
    <>
      <ModuleTabs base="/invoice" label="Invoices" />
      {children}
    </>
  );
}
