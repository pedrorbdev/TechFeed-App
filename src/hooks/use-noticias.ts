import { supabase } from "@/services/supabase";
import { useEffect, useState } from "react";

export function useNoticias() {
  const [noticias, setNoticias] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>(null);

  useEffect(() => {
    const obtenerNoticias = async () => {
      try {
        setLoading(true);
        const { data, error } = await supabase.from("noticias").select("*");

        if (error) {
          //console.error("Error conectando a Supabase:", error);
          setError(error);
        } else {
          //console.log("Datos recibidos:", data);
          setNoticias(data ?? []);
        }
      } catch (err) {
        //console.error("Error conectando a Supabase:", err);
        setError(err);
      } finally {
        setLoading(false);
      }
    };

    obtenerNoticias();
  }, []);

  return { noticias, loading, error };
}
