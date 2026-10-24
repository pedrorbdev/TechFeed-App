import { useEffect, useState } from "react";
import { supabase } from "@/services/supabase";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function useNoticia(id: string | string[] | undefined) {
  const [noticia, setNoticia] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>(null);

  useEffect(() => {
    const obtenerNoticia = async () => {
      if (!id) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const noticiaId = Array.isArray(id) ? id[0] : id;

        if (UUID_REGEX.test(noticiaId)) {
          const { data, error } = await supabase
            .from("noticias")
            .select("*")
            .eq("id", noticiaId)
            .maybeSingle();

          if (error) {
            console.error("Error obteniendo noticia:", error);
            setError(error);
          } else {
            console.log("Noticia recibida:", data);
            setNoticia(data);
          }
          return;
        }

        const { data, error } = await supabase
          .from("noticias")
          .select("*")
          .eq("id", noticiaId)
          .maybeSingle();

        if (error) {
          console.error("Error obteniendo noticia:", error);
          setError(error);
        } else {
          console.log("Noticia recibida:", data);
          setNoticia(data);
        }
      } catch (err) {
        console.error("Error obteniendo noticia:", err);
        setError(err);
      } finally {
        setLoading(false);
      }
    };

    obtenerNoticia();
  }, [id]);

  return { noticia, loading, error };
}
