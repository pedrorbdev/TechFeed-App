import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/services/supabase";

export function useNoticiasRelacionadas(
  currentId: string | undefined,
  category: string | undefined,
  limit: number = 3,
) {
  const { data, isPending } = useQuery({
    queryKey: ["noticias-relacionadas", category, currentId, limit],
    enabled: !!category,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("noticias")
        .select("*")
        .eq("categoria", category)
        .neq("id", currentId || "")
        .limit(limit);

      if (error) throw error;
      return data ?? [];
    },
  });

  return { relacionadas: data ?? [], isLoading: isPending };
}
