import type { CSSProperties } from "react";

export type BrandTheme = {
  organizationId: string;
  primaryColor?: string;
  typography?: "editorial" | "system";
};
export const brandFonts = {
  editorial: {
    sans: '"Archivo", "Segoe UI", sans-serif',
    display: '"Source Serif 4", Georgia, serif',
  },
  system: {
    sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    display: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
};
const linear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
export function hexToOklch(hex: string) {
  const channel = (i: number) => linear(parseInt(hex.slice(i, i + 2), 16) / 255);
  const r = channel(1),
    g = channel(3),
    b = channel(5);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return `oklch(${L.toFixed(6)} ${Math.hypot(a, bb).toFixed(6)} ${(((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360).toFixed(4)})`;
}
export function contrastRatio(a: string, b: string) {
  const luminance = (hex: string) =>
    [1, 3, 5]
      .map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// Only approved data fields become styles. No user CSS, URLs, or markup are accepted.
// Stale data from another organization always resolves to the platform defaults.
export function resolveBrandStyle(
  organizationId?: string,
  theme?: BrandTheme | null,
): CSSProperties {
  if (!organizationId || theme?.organizationId !== organizationId) return {};
  const result: Record<string, string> = {};
  if (theme.typography && Object.hasOwn(brandFonts, theme.typography)) {
    result["--font-body-family"] = brandFonts[theme.typography].sans;
    result["--font-heading-family"] = brandFonts[theme.typography].display;
  }
  if (theme.primaryColor && /^#[0-9a-f]{6}$/i.test(theme.primaryColor)) {
    const color = theme.primaryColor;
    // Burgundy also signals active states and links on the light surfaces.
    // Reject colors that cannot supply readable links and outline controls.
    if (contrastRatio(color, "#FDFAF2") >= 4.5) {
      for (const name of ["primary", "ring", "forest", "mint", "sidebar-primary"])
        result[`--${name}`] = hexToOklch(color);
      for (const name of [
        "primary-foreground",
        "forest-foreground",
        "mint-foreground",
        "sidebar-primary-foreground",
      ])
        result[`--${name}`] = hexToOklch("#FDFAF2");
      result["--accent-foreground"] = hexToOklch(color);
      result["--accent"] = `color-mix(in oklch, ${hexToOklch(color)} 8%, ${hexToOklch("#FDFAF2")})`;
    }
  }
  return result as CSSProperties;
}
