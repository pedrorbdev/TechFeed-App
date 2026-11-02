import { useEffect, useState } from "react";
import { supabase } from "@/services/supabase";

export type InteresCatalogo = {
  id: string;
  label: string;
  slug: string | null;
};

export function useInteresesCatalogo() {
  const [intereses, setIntereses] = useState<InteresCatalogo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<any>(null);

  useEffect(() => {
    const cargar = async () => {
      try {
        setIsLoading(true);
        const { data, error } = await supabase
          .from("intereses")
          .select("*")
          .order("label", { ascending: true });

        if (error) {
          console.error("Error cargando catálogo de intereses:", error);
          setError(error);
        } else {
          setIntereses(data ?? []);
        }
      } catch (err) {
        console.error("Error cargando catálogo de intereses:", err);
        setError(err);
      } finally {
        setIsLoading(false);
      }
    };

    cargar();
  }, []);

  return { intereses, isLoading, error };
}
