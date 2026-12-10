"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { LEMBRETE_OPCOES, partesBR, rotuloDia, rotuloDuracao } from "@/lib/agenda";
import { notificar } from "@/lib/notificacoes";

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

type Intervalo = { inicio: number; fim: number };

/** Compromissos VIVOS do profissional em OUTROS pedidos (para não marcar dois serviços no mesmo horário). */
async function compromissosDoProfissional(
  admin: ReturnType<typeof createAdminClient>,
  providerId: string,
  excetoRequestId: string,
  status: string[] = ["aguardando", "confirmado"],
): Promise<Intervalo[]> {
  const { data } = await admin
    .from("agendamento_dias")
    .select("inicio, duracao_min, agendamento:agendamentos!inner(provider_id, status, request_id)")
    .eq("agendamento.provider_id", providerId)
    .in("agendamento.status", status)
    .neq("agendamento.request_id", excetoRequestId)
    .gte("inicio", new Date(Date.now() - 86_400_000).toISOString());
  return ((data ?? []) as { inicio: string; duracao_min: number }[]).map((d) => {
    const t = new Date(d.inicio).getTime();
    return { inicio: t, fim: t + d.duracao_min * 60_000 };
  });
}

function conflito(dias: DiaEntrada[], ocupados: Intervalo[]): string | null {
  for (const d of dias) {
    const a = new Date(d.inicio).getTime();
    const b = a + d.duracaoMin * 60_000;
    if (ocupados.some((o) => a < o.fim && o.inicio < b)) return rotuloDia(d.inicio);
  }
  return null;
}

/** Quem é quem neste pedido. O cliente fala com UM profissional por vez (o da conversa). */
async function papelNoPedido(
  admin: ReturnType<typeof createAdminClient>,
  uid: string,
  requestId: string,
  providerIdInformado?: string,
) {
  const { data: req } = await admin
    .from("service_requests")
    .select("id, client_id, provider_id, status")
    .eq("id", requestId)
    .maybeSingle();
  if (!req) return { erro: "Pedido não encontrado." } as const;
  if (["concluido", "cancelado"].includes(req.status)) return { erro: "Este serviço já foi encerrado." } as const;

  const souCliente = req.client_id === uid;
  const providerId = souCliente ? (req.provider_id ?? providerIdInformado ?? null) : uid;
  if (!providerId) return { erro: "Escolha o profissional." } as const;
  if (!souCliente && req.provider_id && req.provider_id !== uid) return { erro: "Este serviço é de outro profissional." } as const;

  // o profissional precisa estar na negociação (proposta) ou ser o do serviço
  if (req.provider_id !== providerId) {
    const { data: prop } = await admin
      .from("proposals")
      .select("id")
      .eq("request_id", req.id)
      .eq("provider_id", providerId)
      .maybeSingle();
    if (!prop) return { erro: souCliente ? "Este profissional não está na negociação." : "Envie uma proposta antes de marcar data." } as const;
  }
  return { req, souCliente, providerId } as const;
}

/**
 * Compromissos do profissional que o compositor mostra como OCUPADOS (só o
 * horário — nada de título, cliente ou endereço de outro serviço).
 */
export async function horariosOcupados(
  requestId: string,
  providerId?: string,
): Promise<{ ok: boolean; ocupados?: { inicio: string; fim: string }[]; bloqueados?: string[] }> {
  const uid = await quemChama();
  if (!uid) return { ok: false };
  const admin = createAdminClient();
  const p = await papelNoPedido(admin, uid, requestId, providerId);
  if ("erro" in p) return { ok: false };
  const [ocupados, { data: ind }] = await Promise.all([
    compromissosDoProfissional(admin, p.providerId, requestId),
    admin.from("agenda_indisponivel").select("dia").eq("provider_id", p.providerId).gte("dia", partesBR(new Date()).ymd),
  ]);
  return {
    ok: true,
    ocupados: ocupados.map((o) => ({ inicio: new Date(o.inicio).toISOString(), fim: new Date(o.fim).toISOString() })),
    bloqueados: ((ind ?? []) as { dia: string }[]).map((d) => d.dia),
  };
}

/**
 * Propor data — QUALQUER das pontas (Fixly 15, pág. 6: "quando ele pede outra
 * data, o cliente também tem que ter essa telinha com as datas e duração").
 *
 * Reagendar e "Outra data" são a MESMA coisa: um card novo, proposto por quem
 * pediu a mudança; o anterior vira `substituido`. Quem confirma é sempre a
 * OUTRA ponta (`proposto_por`, 0045).
 *
 * O cliente pode propor direto do card da proposta: se ainda não havia
 * conversa com aquele profissional, ela nasce ativa aqui — ele já mandou
 * proposta para o pedido, e o cliente escolheu marcar com ele.
 */
export async function proporDatas(input: {
  requestId: string;
  titulo: string;
  dias: DiaEntrada[];
  providerId?: string;
}): Promise<Res & { conversationId?: string }> {
  const uid = await quemChama();
  if (!uid) return { ok: false, error: "Não autenticado" };

  const titulo = String(input.titulo ?? "").trim().slice(0, 120);
  if (!titulo) return { ok: false, error: "Dê um título ao serviço." };
  const v = validarDias(input.dias);
  if (!v.ok) return v;

  const admin = createAdminClient();
  const p = await papelNoPedido(admin, uid, input.requestId, input.providerId);
  if ("erro" in p) return { ok: false, error: p.erro };
  const { req, souCliente, providerId } = p;

  // a conversa do serviço com ESTE profissional
  let { data: conv } = await admin
    .from("conversations")
    .select("id, chat_status")
    .eq("type", "servico")
    .eq("request_id", req.id)
    .eq("provider_id", providerId)
    .maybeSingle();
  if (conv?.chat_status === "recusada") return { ok: false, error: "A conversa com esta pessoa foi recusada." };
  if (conv?.chat_status === "encerrada") return { ok: false, error: "Esta negociação foi encerrada." };
  if (!conv) {
    const { data: nova, error: convErr } = await admin
      .from("conversations")
      .insert({ type: "servico", request_id: req.id, provider_id: providerId, chat_status: "ativa", requested_by: uid })
      .select("id, chat_status")
      .single();
    if (convErr || !nova) return { ok: false, error: "Não foi possível abrir a conversa." };
    await admin
      .from("conversation_participants")
      .upsert(
        [
          { conversation_id: nova.id, profile_id: req.client_id },
          { conversation_id: nova.id, profile_id: providerId },
        ],
        { onConflict: "conversation_id,profile_id", ignoreDuplicates: true },
      );
    conv = nova;
  } else if ((conv.chat_status ?? "ativa") === "pendente") {
    // marcar data é aceitar conversar
    await admin.from("conversations").update({ chat_status: "ativa" }).eq("id", conv.id);
  }

  // dia que o profissional bloqueou
  const ymds = [...new Set(v.dias.map((d) => partesBR(d.inicio).ymd))];
  const { data: bloqueados } = await admin
    .from("agenda_indisponivel")
    .select("dia")
    .eq("provider_id", providerId)
    .in("dia", ymds);
  if ((bloqueados ?? []).length > 0) {
    const d = (bloqueados as { dia: string }[])[0].dia.split("-").reverse().slice(0, 2).join("/");
    return {
      ok: false,
      error: souCliente
        ? `O profissional não atende em ${d}. Escolha outro dia.`
        : `Você marcou ${d} como indisponível. Libere o dia no Calendário ou escolha outro.`,
    };
  }

  // "só dá para marcar data quando não tiver nada marcado" (Fixly 15, pág. 7)
  const choque = conflito(v.dias, await compromissosDoProfissional(admin, providerId, req.id));
  if (choque) {
    return {
      ok: false,
      error: souCliente
        ? `O profissional já tem um serviço marcado em ${choque}. Escolha outro horário.`
        : `Você já tem um serviço marcado em ${choque}. Escolha outro horário.`,
    };
  }

  // reagendar / outra data = substituir o vivo (o índice único só deixa um)
  const { data: anterior } = await admin
    .from("agendamentos")
    .select("id")
    .eq("request_id", req.id)
    .eq("provider_id", providerId)
    .in("status", ["aguardando", "confirmado", "outra_data"])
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
      provider_id: providerId,
      client_id: req.client_id,
      titulo,
      status: "aguardando",
      proposto_por: uid,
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

  const lista = v.dias.map((d) => `${rotuloDia(d.inicio)} (${rotuloDuracao(d.duracaoMin)})`).join("; ");
  await mensagem(admin, conv.id, uid, ag.id, `${anterior ? "Nova data proposta" : "Data proposta"}: ${lista}`);

  const destino = souCliente ? providerId : req.client_id;
  await notificar(admin, destino, {
    tipo: "agenda",
    titulo: anterior ? "Pediram outra data" : "Data proposta para o serviço",
    corpo: `${lista}. Confirme ou sugira outra no chat.`,
    link: souCliente ? `/app/prestador/trabalho?job=${req.id}` : `/app/contratante/servico/${req.id}`,
  });
  return { ok: true, agendamentoId: ag.id, conversationId: conv.id };
}

/**
 * Confirmar a data — quem NÃO propôs. "Outra data" agora é `proporDatas` (o
 * compositor abre com os dias atuais); o caminho só-texto continua aqui para
 * os cards antigos.
 */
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
    .select("id, client_id, provider_id, proposto_por, status, conversation_id, request_id")
    .eq("id", agendamentoId)
    .maybeSingle();
  if (!ag || (ag.client_id !== uid && ag.provider_id !== uid)) return { ok: false, error: "Agendamento não encontrado." };
  const proponente = ag.proposto_por ?? ag.provider_id;
  if (proponente === uid) return { ok: false, error: "Quem propôs a data não pode confirmá-la." };

  const { data: req } = await admin.from("service_requests").select("status").eq("id", ag.request_id).maybeSingle();
  if (!req || ["concluido", "cancelado"].includes(req.status)) {
    return { ok: false, error: "Este serviço já foi encerrado." };
  }

  const agora = new Date().toISOString();
  const outro = uid === ag.client_id ? ag.provider_id : ag.client_id;
  const linkOutro = outro === ag.client_id ? `/app/contratante/servico/${ag.request_id}` : `/app/prestador/trabalho?job=${ag.request_id}`;

  if (resposta === "confirmar") {
    if (ag.status !== "aguardando") return { ok: false, error: "Esta data não está mais aguardando resposta." };
    const { data: dias } = await admin
      .from("agendamento_dias")
      .select("inicio, duracao_min")
      .eq("agendamento_id", ag.id)
      .order("inicio");
    const ds = (dias ?? []) as { inicio: string; duracao_min: number }[];
    if (ds.some((d) => new Date(d.inicio).getTime() < Date.now())) {
      return { ok: false, error: "Um dos dias já passou. Peça outra data." };
    }
    // outro serviço pode ter sido CONFIRMADO no mesmo horário enquanto este esperava
    const choque = conflito(
      ds.map((d) => ({ inicio: d.inicio, duracaoMin: d.duracao_min })),
      await compromissosDoProfissional(admin, ag.provider_id, ag.request_id, ["confirmado"]),
    );
    if (choque) return { ok: false, error: `O profissional já tem outro serviço confirmado em ${choque}. Peça outra data.` };

    await admin
      .from("agendamentos")
      .update({ status: "confirmado", respondido_em: agora, updated_at: agora })
      .eq("id", ag.id)
      .eq("status", "aguardando");
    const lista = ds.map((d) => `${rotuloDia(d.inicio)} (${rotuloDuracao(d.duracao_min)})`).join("; ");
    await mensagem(admin, ag.conversation_id, uid, ag.id, `Data confirmada: ${lista}`);
    await notificar(admin, outro, { tipo: "agenda", titulo: "Data confirmada", corpo: lista, link: linkOutro });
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
  await notificar(admin, outro, { tipo: "agenda", titulo: "Pediram outra data", corpo: texto, link: linkOutro });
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
  const outro = uid === ag.client_id ? ag.provider_id : ag.client_id;
  await notificar(admin, outro, {
    tipo: "agenda",
    titulo: "Data cancelada",
    corpo: "O serviço continua; só a data marcada saiu do calendário.",
    link: outro === ag.client_id ? "/app/contratante/calendario" : "/app/prestador/calendario",
  });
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
