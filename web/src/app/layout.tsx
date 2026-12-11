import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { APP_NAME } from "@/config/constants";
import { BrandingProvider } from "@/features/branding/branding-provider";
import { TitleSync } from "@/features/branding/title-sync";
import { titleOf } from "@/lib/branding";
import { getBranding } from "@/lib/server-branding";
import { ConfirmProvider } from "@/components/ui/shared/confirm-dialog";
import { ToastProvider } from "@/components/ui/shared/toast";
import { AuthProvider } from "@/lib/auth/auth-provider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The tab title and logo depend on the saved business details, so pages are built per request.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const title = titleOf(await getBranding());
  return { title: { default: title, template: `%s · ${title}` }, description: `${APP_NAME} — customers, products, stock and GST invoices.` };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const branding = await getBranding();
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ToastProvider>
          <ConfirmProvider>
            <BrandingProvider initial={branding}>
              <TitleSync />
              <AuthProvider>{children}</AuthProvider>
            </BrandingProvider>
          </ConfirmProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
