import "server-only";
import type { createAdminClient } from "@/lib/supabase/server";

/**
 * NOTIFICAÇÕES NO APP — o sininho vermelho (Fixly 15, pág. 6: "tem que ter as
 * notificações que aparecem no vermelhinho de tudo que atualizou").
 *
 * ⚠️ `server-only` e NÃO "use server": se isto fosse server action, qualquer um
 * mandaria POST e escreveria aviso no sininho de qualquer pessoa. Quem chama
 * (notify.actions, agenda.actions, cancelamentos) já conferiu no banco quem é
 * o destinatário; aqui só se grava, com a chave de serviço (a tabela não tem
 * política de INSERT).
 *
 * Falha aqui nunca derruba a ação de quem chamou: aviso é consequência, não
 * pré-condição.
 */
export type Notificacao = {
  tipo: string;
  titulo: string;
  corpo?: string | null;
  /** Caminho interno (começa com "/"). */
  link?: string | null;
  /** Cancelamento e afins: aparece em vermelho e no topo. */
  urgente?: boolean;
};

export async function notificar(
  admin: ReturnType<typeof createAdminClient>,
  userId: string | null | undefined,
  n: Notificacao,
): Promise<boolean> {
  if (!userId) return false;
  try {
    const { error } = await admin.from("notificacoes").insert({
      user_id: userId,
      tipo: n.tipo,
      titulo: n.titulo.slice(0, 140),
      corpo: n.corpo ? n.corpo.slice(0, 400) : null,
      link: n.link && n.link.startsWith("/") ? n.link.slice(0, 300) : null,
      urgente: !!n.urgente,
    });
    if (error) console.error("[notificar]", error.message);
    return !error;
  } catch (e) {
    console.error("[notificar]", e);
    return false;
  }
}

/** Para onde cada lado vai para ver um pedido. */
export function linkDoPedido(papel: "cliente" | "prestador", requestId: string, aba?: "propostas") {
  if (papel === "cliente") return `/app/contratante/servico/${requestId}`;
  return aba === "propostas" ? "/app/prestador/trabalho/propostas" : `/app/prestador/trabalho?job=${requestId}`;
}
