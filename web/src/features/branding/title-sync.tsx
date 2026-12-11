"use client";

import { useEffect } from "react";
import { useBranding } from "./branding-provider";

/** Keeps the tab title's app-name part in step when the tenant name changes without a reload. */
export function TitleSync() {
  const { title } = useBranding();
  useEffect(() => {
    const t = document.title;
    const i = t.lastIndexOf(" · ");
    const page = i >= 0 ? t.slice(0, i + 3) : "";
    document.title = `${page}${title}`;
  }, [title]);
  return null;
}
