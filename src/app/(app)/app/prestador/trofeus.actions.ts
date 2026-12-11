"use server";

import { revalidatePath } from "next/cache";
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

/**
 * Os 2 troféus que aparecem no card do perfil público (Fixly 16, item 2).
 * Quem grava é `fixly_destacar_trofeus` (0047, security definer): só mexe nas
 * linhas de `auth.uid()` e recusa mais de 2.
 */
export async function destacarTrofeus(ids: string[]): Promise<{ ok: true } | { erro: string }> {
  const lista = [...new Set((ids ?? []).filter((x) => typeof x === "string"))];
  if (lista.length > 2) return { erro: "Escolha no máximo 2 troféus." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("fixly_destacar_trofeus", { p_ids: lista });
  if (error) {
    console.error("[trofeus] destacar:", error.message);
    return { erro: "Não foi possível salvar o destaque." };
  }
  revalidatePath("/app/prestador/conquistas");
  revalidatePath("/p/[handle]", "layout");
  return { ok: true };
}
