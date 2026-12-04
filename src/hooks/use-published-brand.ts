import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import type { PublishedBrand } from "@/lib/branding";
export function usePublishedBrand({
  organizationId,
  slug,
}: {
  organizationId?: string;
  slug?: string;
}) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ["published-brand", organizationId ? session?.user.id : null, organizationId ?? slug],
    enabled:
      typeof window !== "undefined" &&
      supabaseConfigured &&
      Boolean(organizationId ? session : slug),
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc(
        organizationId ? "gs_live_brand" : "gs_public_brand",
        organizationId ? { p_organization_id: organizationId } : { p_slug: slug },
      );
      // Installations without the new package retain the platform theme.
      if (error && ["PGRST202", "42883"].includes(error.code)) return null;
      if (error) throw error;
      return data as PublishedBrand | null;
    },
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}
