"use server";

import { createClient } from "@/lib/supabase/server";

/**
 * Comemoração vista. A função do banco só toca nas linhas de `auth.uid()`,
 * então não há id para forjar aqui.
 */
export async function marcarTrofeusVistos() {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fixly_marcar_trofeus_vistos");
  if (error) console.error("[trofeus] marcar vistos:", error.message);
  return { ok: !error };
}
