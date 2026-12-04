import "server-only";

import { statusDaAgenda } from "@/lib/agenda";
import type { EventoCalendario } from "@/components/agenda/Calendario";

/**
 * Carrega o Calendário de quem está logado (RLS da 0043: só as duas pontas).
 * Entram os agendamentos vivos e os cancelados (vermelho riscado, PDF pág. 3);
 * os reagendados (`substituido`) e os que pedem outra data ficam de fora —
 * o que vale é o card novo.
 */
export async function carregarAgenda(
  supabase: any,
  uid: string,
  papel: "prestador" | "contratante",
): Promise<{ eventos: EventoCalendario[]; indisponiveis: string[] }> {
  const coluna = papel === "prestador" ? "provider_id" : "client_id";
  const { data } = await supabase
    .from("agendamentos")
    .select(
      "id, titulo, status, request_id, dias:agendamento_dias(inicio, duracao_min), pedido:service_requests(status, final_price)",
    )
    .eq(coluna, uid)
    .in("status", ["aguardando", "confirmado", "cancelado"])
    .order("created_at", { ascending: false })
    .limit(500);

  const eventos: EventoCalendario[] = ((data ?? []) as any[]).map((a) => {
    const pedido = Array.isArray(a.pedido) ? a.pedido[0] : a.pedido;
    return {
      id: a.id,
      titulo: a.titulo,
      status: statusDaAgenda(a.status, pedido?.status),
      valor: pedido?.final_price != null ? Number(pedido.final_price) : null,
      servicoHref:
        papel === "prestador" ? `/app/prestador/trabalho?job=${a.request_id}` : `/app/contratante/servico/${a.request_id}`,
      dias: ((a.dias ?? []) as { inicio: string; duracao_min: number }[])
        .map((d) => ({ inicio: d.inicio, duracaoMin: d.duracao_min }))
        .sort((x, y) => x.inicio.localeCompare(y.inicio)),
    };
  });

  let indisponiveis: string[] = [];
  if (papel === "prestador") {
    const { data: ind } = await supabase.from("agenda_indisponivel").select("dia").eq("provider_id", uid);
    indisponiveis = ((ind ?? []) as { dia: string }[]).map((d) => d.dia);
  }
  return { eventos, indisponiveis };
}
