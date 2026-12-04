import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from "react";
import { isRasterData, type ResolvedBrand } from "@/lib/branding";
import { resolveBrandStyle, type BrandTheme } from "@/lib/brand-theme";

type BrandIdentity = ResolvedBrand & { company_name?: string; organization_id?: string };
const BrandIdentityContext = createContext<BrandIdentity | null>(null);
const BrandStyleContext = createContext<CSSProperties>({});

// Kept inside the organization subtree; never changes documentElement or localStorage.
// Published identity is supplied by authenticated/public branding RPCs.
export function BrandThemeScope({
  organizationId,
  theme,
  children,
  identity,
  compact = false,
  applyDocumentIcon = false,
}: {
  organizationId: string;
  theme?: BrandTheme | null;
  children: ReactNode;
  identity?: BrandIdentity | null;
  compact?: boolean;
  applyDocumentIcon?: boolean;
}) {
  const style = resolveBrandStyle(organizationId, theme);
  const safeIdentity =
    identity && (!identity.organization_id || identity.organization_id === organizationId)
      ? identity
      : null;
  useEffect(() => {
    if (!applyDocumentIcon || !isRasterData(safeIdentity?.icon_data)) return;
    const node = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!node) return;
    const old = node.getAttribute("href");
    const oldType = node.getAttribute("type");
    const next = safeIdentity.icon_data;
    node.href = next;
    node.type = next.slice(5, next.indexOf(";"));
    return () => {
      if (node.getAttribute("href") !== next) return;
      if (old) node.setAttribute("href", old);
      else node.removeAttribute("href");
      if (oldType) node.setAttribute("type", oldType);
      else node.removeAttribute("type");
    };
  }, [applyDocumentIcon, safeIdentity?.icon_data]);
  return (
    <BrandIdentityContext.Provider value={safeIdentity}>
      <BrandStyleContext.Provider value={style}>
        <div
          data-brand-scope={organizationId}
          style={style}
          className={`font-sans bg-background text-foreground ${compact ? "" : "min-h-screen"}`}
        >
          {children}
        </div>
      </BrandStyleContext.Provider>
    </BrandIdentityContext.Provider>
  );
}

// Portals render outside the scope in the DOM but retain the React context.
export function useBrandStyle() {
  return useContext(BrandStyleContext);
}

export function useBrandIdentity() {
  return useContext(BrandIdentityContext);
}
