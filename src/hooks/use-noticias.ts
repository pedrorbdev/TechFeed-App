import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/services/supabase";

export function useNoticias() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["noticias"],
    queryFn: async () => {
      const { data, error } = await supabase.from("noticias").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });

  return {
    noticias: data ?? [],
    isLoading: isPending,
    error: data === undefined && isError ? error : null,
  };
}
