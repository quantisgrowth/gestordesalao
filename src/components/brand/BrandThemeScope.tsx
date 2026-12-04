import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { resolveBrandStyle, type BrandTheme } from "@/lib/brand-theme";

const BrandStyleContext = createContext<CSSProperties>({});

// Kept inside the organization subtree; never changes documentElement or localStorage.
// Persistence, plan entitlements and publishing will be connected by the white-label package.
export function BrandThemeScope({
  organizationId,
  theme,
  children,
}: {
  organizationId: string;
  theme?: BrandTheme | null;
  children: ReactNode;
}) {
  const style = resolveBrandStyle(organizationId, theme);
  return (
    <BrandStyleContext.Provider value={style}>
      <div
        data-brand-scope={organizationId}
        style={style}
        className="font-sans min-h-screen bg-background text-foreground"
      >
        {children}
      </div>
    </BrandStyleContext.Provider>
  );
}

// Portals render outside the scope in the DOM but retain the React context.
export function useBrandStyle() {
  return useContext(BrandStyleContext);
}
