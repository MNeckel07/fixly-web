"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { LEMBRETE_OPCOES, partesBR, rotuloDia } from "@/lib/agenda";

/**
 * FIXLY CALENDAR — tudo que GRAVA na agenda passa por aqui (migração 0043).
 *
 * ⚠️ Arquivo "use server": cada função exportada é um endpoint que qualquer um
 * aciona por POST. Por isso TODA função começa conferindo quem chama e qual o
 * papel dele NAQUELE pedido — o profissional propõe, o cliente responde, os
 * dois podem cancelar e cuidar dos próprios lembretes. As tabelas não têm
 * política de escrita: sem passar por aqui, ninguém grava.
 *
 * A mensagem do card é inserida com a chave de serviço, em nome de quem fez a
 * ação (`sender_id` = ele). É o que faz o card aparecer no chat dos dois em
 * tempo real, pelo mesmo canal das mensagens comuns.
 */

type Res = { ok: boolean; error?: string; agendamentoId?: string };
type DiaEntrada = { inicio: string; duracaoMin: number };

const MAX_DIAS = 14;
const OFFSETS_VALIDOS = new Set<number>(LEMBRETE_OPCOES.map((o) => o.min));

async function quemChama() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

async function mensagem(
  admin: ReturnType<typeof createAdminClient>,
  conversationId: string | null,
  senderId: string,
  agendamentoId: string,
  body: string,
) {
  if (!conversationId) return;
  const { error } = await admin
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: senderId, body, agendamento_id: agendamentoId });
  if (error) console.error("[agenda] mensagem:", error.message);
}

function validarDias(dias: DiaEntrada[]): { ok: true; dias: DiaEntrada[] } | { ok: false; error: string } {
  if (!Array.isArray(dias) || dias.length === 0) return { ok: false, error: "Escolha pelo menos um dia." };
  if (dias.length > MAX_DIAS) return { ok: false, error: `No máximo ${MAX_DIAS} dias por agendamento.` };
  const agora = Date.now();
  const limite = agora + 366 * 86_400_000;
  const vistos = new Set<number>();
  const limpos: DiaEntrada[] = [];
  for (const d of dias) {
    const t = new Date(d.inicio).getTime();
    if (!Number.isFinite(t)) return { ok: false, error: "Data inválida." };
    if (t < agora - 5 * 60_000) return { ok: false, error: `${rotuloDia(d.inicio)} já passou.` };
    if (t > limite) return { ok: false, error: "A data passa de um ano a partir de hoje." };
    if (vistos.has(t)) return { ok: false, error: `${rotuloDia(d.inicio)} está repetido.` };
    vistos.add(t);
    const dur = Math.round(Number(d.duracaoMin));
    if (!(dur >= 15 && dur <= 960)) return { ok: false, error: "Duração inválida." };
    limpos.push({ inicio: new Date(t).toISOString(), duracaoMin: dur });
  }
  limpos.sort((a, b) => a.inicio.localeCompare(b.inicio));
  return { ok: true, dias: limpos };
}

/**
 * O PROFISSIONAL manda o card (ou reagenda, que é mandar um novo: o anterior
 * vira `substituido`). Exige a conversa do serviço ATIVA entre ele e o cliente.
 */
export async function proporDatas(input: { requestId: string; titulo: string; dias: DiaEntrada[] }): Promise<Res> {
  const uid = await quemChama();
  if (!uid) return { ok: false, error: "Não autenticado" };

  const titulo = String(input.titulo ?? "").trim().slice(0, 120);
  if (!titulo) return { ok: false, error: "Dê um título ao serviço." };
  const v = validarDias(input.dias);
  if (!v.ok) return v;

  const admin = createAdminClient();
  const { data: req } = await admin
    .from("service_requests")
    .select("id, client_id, status")
    .eq("id", input.requestId)
    .maybeSingle();
  if (!req) return { ok: false, error: "Pedido não encontrado." };
  if (["concluido", "cancelado"].includes(req.status)) {
    return { ok: false, error: "Este serviço já foi encerrado." };
  }

  const { data: conv } = await admin
    .from("conversations")
    .select("id, chat_status")
    .eq("type", "servico")
    .eq("request_id", req.id)
    .eq("provider_id", uid)
    .maybeSingle();
  if (!conv) return { ok: false, error: "Só o profissional da conversa pode marcar a data." };
  if ((conv.chat_status ?? "ativa") !== "ativa") return { ok: false, error: "A conversa ainda não foi aceita." };

  // dia bloqueado pelo próprio profissional
  const ymds = [...new Set(v.dias.map((d) => partesBR(d.inicio).ymd))];
  const { data: bloqueados } = await admin
    .from("agenda_indisponivel")
    .select("dia")
    .eq("provider_id", uid)
    .in("dia", ymds);
  if ((bloqueados ?? []).length > 0) {
    const d = (bloqueados as { dia: string }[])[0].dia.split("-").reverse().slice(0, 2).join("/");
    return { ok: false, error: `Você marcou ${d} como indisponível. Libere o dia no Calendário ou escolha outro.` };
  }

  // reagendar = substituir o vivo (o índice único só deixa um)
  const { data: anterior } = await admin
    .from("agendamentos")
    .select("id")
    .eq("request_id", req.id)
    .eq("provider_id", uid)
    .in("status", ["aguardando", "confirmado"])
    .maybeSingle();
  if (anterior) {
    await admin
      .from("agendamentos")
      .update({ status: "substituido", updated_at: new Date().toISOString() })
      .eq("id", anterior.id);
  }

  const { data: ag, error } = await admin
    .from("agendamentos")
    .insert({
      request_id: req.id,
      conversation_id: conv.id,
      provider_id: uid,
      client_id: req.client_id,
      titulo,
      status: "aguardando",
    })
    .select("id")
    .single();
  if (error || !ag) {
    console.error("[agenda] proporDatas:", error?.message);
    return { ok: false, error: "Não foi possível criar o agendamento." };
  }

  const { error: diasErr } = await admin
    .from("agendamento_dias")
    .insert(v.dias.map((d) => ({ agendamento_id: ag.id, inicio: d.inicio, duracao_min: d.duracaoMin })));
  if (diasErr) {
    await admin.from("agendamentos").delete().eq("id", ag.id);
    return { ok: false, error: "Não foi possível gravar os dias." };
  }

  const lista = v.dias.map((d) => rotuloDia(d.inicio)).join("; ");
  await mensagem(admin, conv.id, uid, ag.id, `${anterior ? "Nova data proposta" : "Data proposta"}: ${lista}`);
  return { ok: true, agendamentoId: ag.id };
}

/** O CLIENTE responde: confirmar, ou pedir outra data (também vale depois de confirmado = reagendar). */
export async function responderDatas(
  agendamentoId: string,
  resposta: "confirmar" | "outra_data",
  sugestao?: string,
): Promise<Res> {
  const uid = await quemChama();
  if (!uid) return { ok: false, error: "Não autenticado" };
  const admin = createAdminClient();

  const { data: ag } = await admin
    .from("agendamentos")
    .select("id, client_id, status, conversation_id, request_id")
    .eq("id", agendamentoId)
    .maybeSingle();
  if (!ag || ag.client_id !== uid) return { ok: false, error: "Agendamento não encontrado." };

  const { data: req } = await admin.from("service_requests").select("status").eq("id", ag.request_id).maybeSingle();
  if (!req || ["concluido", "cancelado"].includes(req.status)) {
    return { ok: false, error: "Este serviço já foi encerrado." };
  }

  const agora = new Date().toISOString();
  if (resposta === "confirmar") {
    if (ag.status !== "aguardando") return { ok: false, error: "Esta data não está mais aguardando resposta." };
    const { data: dias } = await admin
      .from("agendamento_dias")
      .select("inicio")
      .eq("agendamento_id", ag.id)
      .order("inicio");
    if ((dias ?? []).some((d: { inicio: string }) => new Date(d.inicio).getTime() < Date.now())) {
      return { ok: false, error: "Um dos dias já passou. Peça outra data." };
    }
    await admin
      .from("agendamentos")
      .update({ status: "confirmado", respondido_em: agora, updated_at: agora })
      .eq("id", ag.id)
      .eq("status", "aguardando");
    const lista = (dias ?? []).map((d: { inicio: string }) => rotuloDia(d.inicio)).join("; ");
    await mensagem(admin, ag.conversation_id, uid, ag.id, `Data confirmada: ${lista}`);
    return { ok: true, agendamentoId: ag.id };
  }

  if (!["aguardando", "confirmado"].includes(ag.status)) {
    return { ok: false, error: "Esta data não pode mais ser alterada." };
  }
  const texto = String(sugestao ?? "").trim().slice(0, 300) || null;
  await admin
    .from("agendamentos")
    .update({ status: "outra_data", sugestao: texto, respondido_em: agora, updated_at: agora })
    .eq("id", ag.id);
  await mensagem(
    admin,
    ag.conversation_id,
    uid,
    ag.id,
    texto ? `Pedi outra data. Sugestão: ${texto}` : "Pedi outra data. Pode propor um novo dia?",
  );
  return { ok: true, agendamentoId: ag.id };
}

/**
 * Cancelar a DATA (qualquer das pontas). Cancelar o SERVIÇO continua sendo o
 * fluxo de sempre, na tela do pedido — é lá que a política de cancelamento do
 * Fixly (taxas, reembolso) é aplicada. O card leva até ela.
 */
export async function cancelarDatas(agendamentoId: string): Promise<Res> {
  const uid = await quemChama();
  if (!uid) return { ok: false, error: "Não autenticado" };
  const admin = createAdminClient();
  const { data: ag } = await admin
    .from("agendamentos")
    .select("id, client_id, provider_id, status, conversation_id")
    .eq("id", agendamentoId)
    .maybeSingle();
  if (!ag || (ag.client_id !== uid && ag.provider_id !== uid)) return { ok: false, error: "Agendamento não encontrado." };
  if (!["aguardando", "confirmado", "outra_data"].includes(ag.status)) {
    return { ok: false, error: "Este agendamento já foi encerrado." };
  }
  const agora = new Date().toISOString();
  await admin
    .from("agendamentos")
    .update({ status: "cancelado", cancelado_por: uid, cancelado_em: agora, updated_at: agora })
    .eq("id", ag.id);
  await mensagem(admin, ag.conversation_id, uid, ag.id, "Agendamento cancelado.");
  return { ok: true, agendamentoId: ag.id };
}

/** Título editável (lápis do card) — só o profissional, enquanto o agendamento vive. */
export async function editarTituloAgenda(agendamentoId: string, titulo: string): Promise<Res> {
  const uid = await quemChama();
  if (!uid) return { ok: false, error: "Não autenticado" };
  const t = String(titulo ?? "").trim().slice(0, 120);
  if (!t) return { ok: false, error: "O título não pode ficar vazio." };
  const admin = createAdminClient();
  const { error, count } = await admin
    .from("agendamentos")
    .update({ titulo: t, updated_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", agendamentoId)
    .eq("provider_id", uid)
    .in("status", ["aguardando", "confirmado", "outra_data"]);
  if (error || !count) return { ok: false, error: "Não foi possível alterar o título." };
  return { ok: true, agendamentoId };
}

/** Os MEUS lembretes neste agendamento — não mexe nos da outra ponta. */
export async function salvarLembretes(agendamentoId: string, offsets: number[]): Promise<Res> {
  const uid = await quemChama();
  if (!uid) return { ok: false, error: "Não autenticado" };
  const limpos = [...new Set((offsets ?? []).map(Number))].filter((o) => OFFSETS_VALIDOS.has(o));
  const admin = createAdminClient();
  const { data: ag } = await admin
    .from("agendamentos")
    .select("id, client_id, provider_id")
    .eq("id", agendamentoId)
    .maybeSingle();
  if (!ag || (ag.client_id !== uid && ag.provider_id !== uid)) return { ok: false, error: "Agendamento não encontrado." };
  const { error } = await admin
    .from("agendamento_lembretes")
    .upsert({ agendamento_id: ag.id, user_id: uid, offsets_min: limpos }, { onConflict: "agendamento_id,user_id" });
  if (error) return { ok: false, error: "Não foi possível salvar os lembretes." };
  return { ok: true, agendamentoId: ag.id };
}
