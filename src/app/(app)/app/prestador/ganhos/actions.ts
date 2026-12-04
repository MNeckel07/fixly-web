"use server";

import { createClient } from "@/lib/supabase/server";
import { avisarEquipe } from "@/lib/staff";
import { brl } from "@/lib/pricing";

export interface Balance {
  liberado: number;
  a_liberar: number;
  em_servico: number;
  adiantado: number;
  sacado: number;
  disponivel: number;
}

/** Saldo da carteira, calculado no banco (RPC `provider_balance`). */
export async function getBalance(): Promise<Balance> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("provider_balance");
  const row = Array.isArray(data) ? data[0] : data;
  return {
    liberado: Number(row?.liberado ?? 0),
    a_liberar: Number(row?.a_liberar ?? 0),
    em_servico: Number(row?.em_servico ?? 0),
    adiantado: Number(row?.adiantado ?? 0),
    sacado: Number(row?.sacado ?? 0),
    disponivel: Number(row?.disponivel ?? 0),
  };
}

/**
 * Pede um saque. O VALOR é validado no banco (`request_withdrawal`), que
 * recalcula o saldo disponível — o cliente não decide quanto pode sacar.
 */
export async function requestWithdrawal(amount: number): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { error } = await supabase.rpc("request_withdrawal", { p_amount: amount });
  if (error) return { ok: false, error: error.message.replace(/^.*?:\s*/, "") };
  /**
   * "O SAQUE NÃO ESTÁ FUNCIONANDO" (Fixly 14, pág. 8). O pedido sempre foi
   * gravado — o que faltava era alguém SABER dele: o Pix é feito à mão no
   * painel, e nada avisava a equipe. Agora vai e-mail e o menu mostra o número.
   */
  const { data: me } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  await avisarEquipe({
    perm: "vendas",
    subject: `Saque solicitado: ${brl(amount)}`,
    title: "Pedido de saque",
    lead: `<b>${(me?.full_name ?? "Um profissional").replace(/[<>&"]/g, "")}</b> pediu o saque de <b>${brl(amount)}</b>. Faça o Pix para a chave cadastrada e marque como pago no painel.`,
    path: "/admin/saques",
    cta: "Abrir saques",
  });
  return { ok: true };
}
