import type { createClient } from "@/lib/supabase/client";

/**
 * O que o card PREENCHE SOZINHO (Fixly Calendar, pág. 1): endereço e valor
 * vêm do pedido; nada disso é digitado nem gravado no agendamento.
 *
 * Valor: `final_price` (gravado no aceite, já com o frete) e, antes do aceite,
 * a proposta deste profissional que o cliente aceitou. Lido na hora — "se
 * mudar, faz nova proposta e o card atualiza sozinho".
 */
export type DadosDoPedido = {
  endereco: string | null;
  valor: number | null;
  descricao: string | null;
  categoria: string | null;
  status: string | null;
};

export async function dadosDoPedido(
  supabase: ReturnType<typeof createClient>,
  requestId: string,
  providerId: string,
): Promise<DadosDoPedido> {
  const [{ data: req }, { data: prop }] = await Promise.all([
    supabase
      .from("service_requests")
      .select("address, final_price, description, status, category:service_categories(name)")
      .eq("id", requestId)
      .maybeSingle(),
    supabase
      .from("proposals")
      .select("price, travel_fee, status")
      .eq("request_id", requestId)
      .eq("provider_id", providerId)
      .maybeSingle(),
  ]);
  const r = req as any;
  const p = prop as any;
  const categoria = r ? (Array.isArray(r.category) ? r.category[0] : r.category)?.name ?? null : null;
  const valorProposta =
    p && p.status === "aceita" ? Number(p.price) + Number(p.travel_fee ?? 0) : null;
  return {
    endereco: r?.address ?? null,
    valor: r?.final_price != null ? Number(r.final_price) : valorProposta,
    descricao: r?.description ?? null,
    categoria,
    status: r?.status ?? null,
  };
}
