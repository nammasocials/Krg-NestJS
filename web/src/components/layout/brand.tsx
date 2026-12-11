"use client";

import { cn } from "@/lib/utils";
import { useBranding } from "@/features/branding/branding-provider";

type BrandProps = {
  /** Logo size in px (the logo is square and round). */
  size?: number;
  /** Responsive logo sizing classes (e.g. "size-9 md:size-12"); replaces the fixed `size` style. */
  imageClassName?: string;
  /** Element used for the app name; use "h1" when the brand is the page heading. */
  nameAs?: "h1" | "span";
  className?: string;
  nameClassName?: string;
};

/** Logo + "{app name} - {tenant name}". Shared by the public layout, the authenticated header and the loader. */
export function Brand({ size = 64, imageClassName, nameAs: Name = "span", className, nameClassName }: BrandProps) {
  const { title, logoSrc } = useBranding();
  return (
    <div className={cn("flex items-center gap-3", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the logo may be an uploaded file served by the API */}
      <img
        src={logoSrc}
        alt={`${title} logo`}
        width={size}
        height={size}
        style={imageClassName ? undefined : { width: size, height: size }}
        className={cn("rounded-full object-cover", imageClassName)}
      />
      <Name className={cn("font-bold text-gray-800", nameClassName)}>{title}</Name>
    </div>
  );
}

/** Just the logo, for the loading screen. */
export function BrandLogo({ size = 64, className }: { size?: number; className?: string }) {
  const { title, logoSrc } = useBranding();
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the logo may be an uploaded file served by the API
    <img src={logoSrc} alt={`${title} logo`} width={size} height={size} style={{ width: size, height: size }} className={cn("rounded-full object-cover", className)} />
  );
}
