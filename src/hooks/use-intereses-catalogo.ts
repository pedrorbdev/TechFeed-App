import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/services/supabase";

export type InteresCatalogo = {
  id: string;
  label: string;
  slug: string | null;
};

export function useInteresesCatalogo() {
  const { data, isPending, isError, error } = useQuery<InteresCatalogo[]>({
    queryKey: ["intereses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("intereses")
        .select("*")
        .order("label", { ascending: true });

      if (error) throw error;
      return data ?? [];
    },
  });

  return {
    intereses: data ?? [],
    isLoading: isPending,
    error: data === undefined && isError ? error : null,
  };
}
