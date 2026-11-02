import { useEffect, useState } from "react";
import { supabase } from "@/services/supabase";

const PREFERENCIAS_ID = "00000000-0000-0000-0000-000000000001";

export function usePreferenciasIntereses() {
  const [selected, setSelected] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<any>(null);

  useEffect(() => {
    const cargar = async () => {
      try {
        setIsLoading(true);
        const { data, error } = await supabase
          .from("preferencias_usuario")
          .select("selected_interests")
          .eq("id", PREFERENCIAS_ID)
          .single();

        if (error) {
          console.error("Error cargando preferencias:", error);
          setError(error);
        } else {
          setSelected(Array.isArray(data?.selected_interests) ? data.selected_interests : []);
        }
      } catch (err) {
        console.error("Error cargando preferencias:", err);
        setError(err);
      } finally {
        setIsLoading(false);
      }
    };

    cargar();
  }, []);

  const toggle = async (id: string) => {
    const yaSeleccionado = selected.includes(id);
    const nuevoListado = yaSeleccionado
      ? selected.filter((item) => item !== id)
      : [...selected, id];

    const anterior = selected;
    setSelected(nuevoListado);
    setSaving(true);

    try {
      const { error } = await supabase
        .from("preferencias_usuario")
        .update({ selected_interests: nuevoListado })
        .eq("id", PREFERENCIAS_ID);

      if (error) {
        console.error("Error guardando preferencias:", error);
        setError(error);
        setSelected(anterior);
      }
    } catch (err) {
      console.error("Error guardando preferencias:", err);
      setError(err);
      setSelected(anterior);
    } finally {
      setSaving(false);
    }
  };

  return { selected, isLoading, saving, toggle, error };
}
