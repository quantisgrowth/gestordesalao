import { getSupabase } from "@/lib/supabase";
import { contrastRatio, type BrandTheme } from "@/lib/brand-theme";

export type BrandFeatures = {
  identity: boolean;
  theme: boolean;
  page: boolean;
  hide_platform: boolean;
  custom_domain: boolean;
};
export type BrandConfig = {
  display_name: string;
  description: string;
  contact_phone: string;
  website: string;
  instagram: string;
  primary_color: string;
  typography: "editorial" | "system";
  hide_platform: boolean;
  logo_id: string | null;
  logo_dark_id: string | null;
  icon_id: string | null;
  cover_id: string | null;
};
export type ResolvedBrand = BrandConfig & {
  logo_data?: string | null;
  logo_dark_data?: string | null;
  icon_data?: string | null;
  cover_data?: string | null;
};
export type PublishedBrand = ResolvedBrand & {
  organization_id: string;
  slug: string;
  company_name: string;
};
export type BrandingState = {
  revision: number;
  manager_can_edit: boolean;
  can_edit: boolean;
  features: BrandFeatures;
  draft: ResolvedBrand;
  published: PublishedBrand | null;
  published_version_id: string | null;
  versions: { id: string; version_number: number; created_at: string; author: string }[];
  events: {
    action: string;
    created_at: string;
    author: string;
    details: Record<string, unknown>;
  }[];
};
export type BrandPlan = { plan_code: string; features: BrandFeatures; revision: number };
export const defaultBrand: BrandConfig = {
  display_name: "",
  description: "",
  contact_phone: "",
  website: "",
  instagram: "",
  primary_color: "#832332",
  typography: "editorial",
  hide_platform: false,
  logo_id: null,
  logo_dark_id: null,
  icon_id: null,
  cover_id: null,
};
export const featureLabels: Record<keyof BrandFeatures, string> = {
  identity: "Nome, logos e ícone",
  theme: "Cores e tipografia",
  page: "Capa, apresentação e contatos",
  hide_platform: "Remover assinatura da plataforma",
  custom_domain: "Domínio próprio (etapa futura)",
};
export function serializeBrand(config: ResolvedBrand): BrandConfig {
  return Object.fromEntries(
    Object.keys(defaultBrand).map((key) => [
      key,
      config[key as keyof BrandConfig] ?? defaultBrand[key as keyof BrandConfig],
    ]),
  ) as BrandConfig;
}
export function validateBrand(config: BrandConfig) {
  if (
    !/^#[0-9a-f]{6}$/i.test(config.primary_color) ||
    contrastRatio(config.primary_color, "#FDFAF2") < 4.5
  )
    throw new Error("Escolha uma cor principal mais escura, com contraste mínimo de 4,5:1.");
  for (const field of ["website", "instagram"] as const) {
    if (!config[field]) continue;
    let url: URL;
    try {
      url = new URL(config[field]);
    } catch {
      throw new Error("Informe links HTTPS válidos.");
    }
    if (url.protocol !== "https:" || url.username || url.password)
      throw new Error("Informe links HTTPS sem credenciais.");
  }
}
export function brandTheme(brand?: PublishedBrand | null): BrandTheme | null {
  return brand
    ? {
        organizationId: brand.organization_id,
        primaryColor: brand.primary_color,
        typography: brand.typography,
      }
    : null;
}
export function brandingError(error: unknown): string {
  const e = error as { code?: string; message?: string };
  if (["PGRST202", "42883", "42P01"].includes(e?.code ?? ""))
    return "A personalização ainda precisa ser ativada pelo administrador neste ambiente.";
  if (e?.code === "40001")
    return "A configuração foi alterada em outra sessão. Atualize a página antes de continuar.";
  if (e?.code === "42501") return "Seu acesso ou o plano desta empresa não permite esta alteração.";
  if (e?.code === "22023") return e.message || "Confira os campos da marca.";
  if (error instanceof Error && !e.code) return error.message;
  return "Não foi possível confirmar a operação. Verifique a conexão e tente novamente.";
}
export async function brandingRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) throw error;
  if (data === null) throw new Error("A empresa ou a marca não está disponível.");
  return data as T;
}
export function isRasterData(value?: string | null): value is string {
  return !!value && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}
// Normalize raster files in the browser; no SVG, arbitrary URL or executable upload.
export async function prepareBrandImage(file: File, slot: "logo" | "logo_dark" | "icon" | "cover") {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error("Envie uma imagem PNG, JPEG ou WebP de até 5 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 20000000)
      throw new Error("Escolha uma imagem com até 20 megapixels.");
    const limit = slot === "icon" ? 256 : slot === "cover" ? 1536 : 1024;
    const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível preparar a imagem.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.55, 0.4]) {
      const dataUrl = canvas.toDataURL("image/webp", quality);
      const [header, base64] = dataUrl.split(",");
      if (!base64 || !header) continue;
      if ((base64.length * 3) / 4 <= 262144)
        return { mime: header.slice(5, header.indexOf(";")), base64, dataUrl };
    }
    throw new Error(
      "A imagem ficou muito grande. Use um arquivo com menos detalhes ou menor resolução.",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
