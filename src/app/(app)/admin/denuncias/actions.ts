"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/appRole";
import type { PedidoDeEstorno } from "@/lib/estornoServidor";

/**
 * O painel PEDE o estorno ao site: só lá existem as credenciais do gateway
 * (docs/10). Vai a sessão de quem clicou, e o site confere papel e permissão.
 */
export async function estornarPagamento(input: PedidoDeEstorno): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: { session } } = await supabase.auth.getSession();
  if (!user || !session) return { ok: false, error: "Não autenticado" };

  let res: { ok: boolean; error?: string };
  try {
    const r = await fetch(`${siteUrl()}/api/pagamentos/estorno`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(input),
      cache: "no-store",
      redirect: "error",
    });
    res = await r.json();
  } catch (e) {
    console.error("[estorno] site sem resposta:", e);
    return { ok: false, error: "O site não respondeu. Aguarde 2 minutos e repita com o mesmo valor." };
  }
  revalidatePath("/admin/denuncias");
  return { ok: res?.ok === true, error: res?.error };
}
