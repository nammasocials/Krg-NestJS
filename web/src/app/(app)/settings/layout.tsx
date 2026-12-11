import { SettingsTabs } from "@/features/settings/settings-tabs";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <section>
      <h1 className="sr-only">Settings</h1>
      <SettingsTabs />
      {children}
    </section>
  );
}
