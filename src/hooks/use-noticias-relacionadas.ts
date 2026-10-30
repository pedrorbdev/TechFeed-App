import { useEffect, useState } from "react";
import { supabase } from "@/services/supabase";

export function useNoticiasRelacionadas(
  currentId: string | undefined,
  category: string | undefined,
  limit: number = 3
) {
  const [relacionadas, setRelacionadas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const obtenerRelacionadas = async () => {
      if (!category) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const { data, error } = await supabase
          .from("noticias")
          .select("*")
          .eq("categoria", category)
          .neq("id", currentId || "")
          .limit(limit);

        if (error) {
          console.error("Error obteniendo relacionadas:", error);
        } else {
          setRelacionadas(data ?? []);
        }
      } catch (err) {
        console.error("Error obteniendo relacionadas:", err);
      } finally {
        setLoading(false);
      }
    };

    obtenerRelacionadas();
  }, [currentId, category, limit]);

  return { relacionadas, loading };
}
