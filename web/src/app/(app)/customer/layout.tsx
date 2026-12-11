import { ModuleTabs } from "@/components/layout/module/module-tab-bar";

export default function CustomersLayout({ children }: LayoutProps<"/customer">) {
  return (
    <>
      <ModuleTabs base="/customer" label="Customers" />
      {children}
    </>
  );
}
