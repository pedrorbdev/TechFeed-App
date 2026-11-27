import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/services/supabase";
import { guardarIdiomaContenidoLocal } from "@/services/preferencia-idioma";
import {
  IDIOMA_CONTENIDO_DEFAULT,
  normalizarIdiomaContenido,
  type IdiomaContenido,
} from "@/types/idioma-contenido";

const PREFERENCIAS_ID = "00000000-0000-0000-0000-000000000001";
const queryKey = ["preferencia-idioma-contenido"];

export function usePreferenciaIdioma() {
  const queryClient = useQueryClient();

  const query = useQuery<IdiomaContenido>({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("preferencias_usuario")
        .select("idioma_contenido")
        .eq("id", PREFERENCIAS_ID)
        .single();

      if (error) throw error;
      return normalizarIdiomaContenido(data?.idioma_contenido);
    },
  });

  const mutation = useMutation({
    // Sin red, la escritura debe intentarse y fallar para que `onError` revierta
    // la selección; con el default ("online") la mutación se queda en pausa.
    networkMode: "always",
    mutationFn: async (idioma: IdiomaContenido) => {
      const { error } = await supabase
        .from("preferencias_usuario")
        .update({ idioma_contenido: idioma })
        .eq("id", PREFERENCIAS_ID);

      if (error) throw error;
      return idioma;
    },
    onMutate: async (idioma) => {
      await queryClient.cancelQueries({ queryKey });
      const anterior =
        queryClient.getQueryData<IdiomaContenido>(queryKey) ??
        IDIOMA_CONTENIDO_DEFAULT;
      queryClient.setQueryData(queryKey, idioma);
      void guardarIdiomaContenidoLocal(idioma);
      return { anterior };
    },
    onError: (_err, _idioma, ctx) => {
      if (__DEV__) console.warn("[idioma-contenido] mutation error", _err);
      if (ctx) {
        queryClient.setQueryData(queryKey, ctx.anterior);
        void guardarIdiomaContenidoLocal(ctx.anterior);
      }
    },
    onSuccess: (idioma) => {
      void guardarIdiomaContenidoLocal(idioma);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  useEffect(() => {
    if (query.data) {
      void guardarIdiomaContenidoLocal(query.data);
    }
  }, [query.data]);

  useEffect(() => {
    if (__DEV__ && query.error) {
      console.warn("[idioma-contenido] query error", query.error);
    }
  }, [query.error]);

  const error =
    mutation.error ?? (query.data === undefined ? query.error : null) ?? null;

  return {
    idioma: query.data ?? IDIOMA_CONTENIDO_DEFAULT,
    isLoading: query.isPending,
    saving: mutation.isPending,
    setIdioma: (idioma: IdiomaContenido) => mutation.mutate(idioma),
    error,
  };
}
