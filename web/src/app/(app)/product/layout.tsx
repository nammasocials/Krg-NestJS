import { ModuleTabs } from "@/components/layout/module/module-tab-bar";

export default function ProductsLayout({ children }: LayoutProps<"/product">) {
  return (
    <>
      <ModuleTabs base="/product" label="Products" />
      {children}
    </>
  );
}
