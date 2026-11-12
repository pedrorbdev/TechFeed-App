import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/services/supabase";

const PREFERENCIAS_ID = "00000000-0000-0000-0000-000000000001";
const queryKey = ["preferencias-intereses"];

export function usePreferenciasIntereses() {
  const queryClient = useQueryClient();

  const query = useQuery<string[]>({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("preferencias_usuario")
        .select("selected_interests")
        .eq("id", PREFERENCIAS_ID)
        .single();

      if (error) throw error;
      return Array.isArray(data?.selected_interests)
        ? data.selected_interests
        : [];
    },
  });

  const mutation = useMutation({
    // Sin red, la escritura debe intentarse y fallar para que `onError` revierta
    // la selección; con el default ("online") la mutación se queda en pausa.
    networkMode: "always",
    mutationFn: async (nuevoListado: string[]) => {
      const { error } = await supabase
        .from("preferencias_usuario")
        .update({ selected_interests: nuevoListado })
        .eq("id", PREFERENCIAS_ID);

      if (error) throw error;
      return nuevoListado;
    },
    onMutate: async (nuevoListado) => {
      await queryClient.cancelQueries({ queryKey });
      const anterior = queryClient.getQueryData<string[]>(queryKey) ?? [];
      queryClient.setQueryData(queryKey, nuevoListado);
      return { anterior };
    },
    onError: (_err, _nuevo, ctx) => {
      if (ctx) queryClient.setQueryData(queryKey, ctx.anterior);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const toggle = (id: string) => {
    const actual = query.data ?? [];
    const nuevo = actual.includes(id)
      ? actual.filter((item) => item !== id)
      : [...actual, id];

    mutation.mutate(nuevo);
  };

  return {
    selected: query.data ?? [],
    isLoading: query.isPending,
    saving: mutation.isPending,
    toggle,
    error: query.data === undefined && query.isError ? query.error : null,
  };
}
