/** The site setting "set name / items per set" (Site & business). Defaults match the original "Pack of 10". */
export interface PackConfig {
  name: string;
  size: number;
}

export const DEFAULT_PACK: PackConfig = { name: "Pack", size: 10 };

export const PACK_SIZE_MIN = 2;
export const PACK_SIZE_MAX = 1000;
export const PACK_NAME_MAX = 20;

let current: PackConfig = DEFAULT_PACK;

/** The value in force; set from the public branding when the app loads and after the settings are saved. */
export const getPack = (): PackConfig => current;

export function setPack(next: Partial<PackConfig> | null | undefined): void {
  const name = next?.name?.trim();
  const size = next?.size;
  current = {
    name: name || DEFAULT_PACK.name,
    size: typeof size === "number" && Number.isInteger(size) && size >= PACK_SIZE_MIN ? size : DEFAULT_PACK.size,
  };
}

export const packPlural = (name: string): string => `${name}s`;
export const packShort = (name: string): string => (name === DEFAULT_PACK.name ? "pk" : name.slice(0, 3).toLowerCase());
