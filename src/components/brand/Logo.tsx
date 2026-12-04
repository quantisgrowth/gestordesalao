import { useState, useEffect } from "react";
import { useBrandIdentity } from "./BrandThemeScope";
import { isRasterData } from "@/lib/branding";
import { cn } from "@/lib/utils";

export function Logo({
  className,
  tone = "dark",
}: {
  className?: string;
  tone?: "dark" | "light";
}) {
  const identity = useBrandIdentity();
  const custom = !!(
    identity?.display_name ||
    identity?.logo_data ||
    identity?.logo_dark_data ||
    identity?.hide_platform
  );
  const name = custom
    ? identity?.display_name || identity?.company_name || "Estabelecimento"
    : "Gestor de Salão";
  const image =
    tone === "light" ? identity?.logo_dark_data || identity?.logo_data : identity?.logo_data;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [image]);
  if (custom)
    return (
      <span
        className={cn(
          "inline-flex min-w-0 items-center gap-3",
          tone === "light" ? "text-sidebar-foreground" : "text-foreground",
          className,
        )}
      >
        {isRasterData(image) && !failed ? (
          <img
            src={image}
            alt={name}
            className="max-h-12 max-w-[180px] object-contain"
            onError={() => setFailed(true)}
          />
        ) : (
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-primary text-sm font-bold text-primary-foreground"
            aria-hidden="true"
          >
            {name
              .split(/\s+/)
              .map((word) => word[0])
              .slice(0, 2)
              .join("")}
          </span>
        )}
        <span className="min-w-0 break-words font-display text-base font-semibold">{name}</span>
      </span>
    );
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-2 font-display font-bold",
        tone === "light" ? "text-sidebar-foreground" : "text-foreground",
        className,
      )}
    >
      <span
        className="grid h-9 w-9 shrink-0 place-items-center rounded-[14px] bg-primary text-primary-foreground"
        aria-hidden="true"
      >
        <svg viewBox="0 0 40 40" className="h-8 w-8" fill="currentColor">
          <text
            x="20"
            y="26"
            textAnchor="middle"
            fontFamily="Archivo, sans-serif"
            fontSize="17"
            fontWeight="700"
            letterSpacing="-1"
          >
            GS
          </text>
        </svg>
      </span>
      <span className="text-left text-sm leading-tight sm:text-base">
        <span className="block">Gestor de</span>
        <span className="block">Salão</span>
      </span>
    </span>
  );
}
