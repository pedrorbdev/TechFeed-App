import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { supabase } from "@/services/supabase";

const CLAVE_NOTICIAS = ["noticias"];

// El detalle comparte fila con la lista del feed (`select("*")`), así que sin red
// puede servirse desde la caché de `["noticias"]` aunque ese detalle no se haya
// abierto antes.
function buscarNoticiaEnCache(queryClient: QueryClient, noticiaId?: string) {
  if (!noticiaId) return undefined;

  const noticias = queryClient.getQueryData<any[]>(CLAVE_NOTICIAS);
  return noticias?.find(
    (noticia) =>
      noticia?.id === noticiaId ||
      noticia?.uuid === noticiaId ||
      noticia?._id === noticiaId,
  );
}

export function useNoticia(id: string | string[] | undefined) {
  const noticiaId = Array.isArray(id) ? id[0] : id;
  const queryClient = useQueryClient();

  const { data, isPending, isError, error } = useQuery({
    queryKey: ["noticia", noticiaId],
    enabled: !!noticiaId,
    initialData: () => buscarNoticiaEnCache(queryClient, noticiaId),
    // La antigüedad del seed es la de la lista: si el feed está fresco no hace
    // falta pedir el detalle; si está viejo, se refresca en segundo plano.
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(CLAVE_NOTICIAS)?.dataUpdatedAt ?? 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("noticias")
        .select("*")
        .eq("id", noticiaId)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });

  return {
    noticia: data ?? null,
    isLoading: isPending,
    error: data === undefined && isError ? error : null,
  };
}
