import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type TrofeuGanho = { trofeu_id: string; conquistado_em: string; visto_em?: string | null; destaque?: boolean | null };

/**
 * Troféus e progresso do prestador LOGADO (a RLS só devolve os dele).
 *
 * Troféu é enfeite: se a 0046 ainda não estiver no banco, a tela segue sem
 * eles em vez de cair — mas o erro vai para o log, para não sumir calado.
 */
export async function meusTrofeus(supabase: Supa) {
  const [{ data: ganhos, error: e1 }, { data: prog, error: e2 }] = await Promise.all([
    supabase.from("trofeus_conquistados").select("*"),
    supabase.rpc("fixly_meu_progresso_trofeus"),
  ]);
  if (e1 || e2) console.error("[trofeus] leitura falhou:", e1?.message ?? e2?.message);
  const p = Array.isArray(prog) ? prog[0] : prog;
  return {
    ganhos: (ganhos ?? []) as TrofeuGanho[],
    servicos: Number(p?.servicos ?? 0),
    aprovadoEm: (p?.aprovado_em ?? null) as string | null,
  };
}

/** Troféus ainda não comemorados — a tela de "Novo troféu!". */
export async function trofeusNaoVistos(supabase: Supa) {
  const { data, error } = await supabase
    .from("trofeus_conquistados")
    .select("trofeu_id, conquistado_em")
    .is("visto_em", null)
    .order("conquistado_em");
  if (error) {
    console.error("[trofeus] não vistos:", error.message);
    return [];
  }
  return (data ?? []) as TrofeuGanho[];
}

/** Vitrine do perfil público: id, data e (com a 0047) se é destaque. */
export async function trofeusPublicos(supabase: Supa, profileId: string) {
  const { data, error } = await supabase.rpc("fixly_trofeus_publicos", { p_profile: profileId });
  if (error) {
    console.error("[trofeus] públicos:", error.message);
    return [];
  }
  return (data ?? []) as TrofeuGanho[];
}
