"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { LEMBRETE_OPCOES, partesBR, rotuloDia, rotuloDuracao } from "@/lib/agenda";
import { choqueCom, intervaloDe, sobrepoe, type Intervalo } from "@/lib/agendaConflito";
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
  for (let i = 1; i < limpos.length; i++) {
    const [a, b] = [limpos[i - 1], limpos[i]];
    if (sobrepoe(intervaloDe(a.inicio, a.duracaoMin), intervaloDe(b.inicio, b.duracaoMin))) {
      return { ok: false, error: `${rotuloDia(a.inicio)} e ${rotuloDia(b.inicio)} estão no mesmo horário.` };
    }
  }
  return { ok: true, dias: limpos };
}

type Ponta = "provider_id" | "client_id";
type Admin = ReturnType<typeof createAdminClient>;

/**
 * Horários já tomados de UMA pessoa em OUTROS pedidos — vale para as duas
 * pontas. Até o Fixly 16 só o profissional era conferido, e o cliente marcava
 * dois serviços no mesmo horário (Pendências, item 2).
 *
 * ⚠️ Falha de leitura LANÇA: tratar erro como "agenda livre" deixaria passar
 * justamente o que esta conferência existe para barrar.
 */
async function compromissosDe(
  admin: Admin,
  ponta: Ponta,
  pessoaId: string,
  excetoRequestId: string,
  status: string[] = ["aguardando", "confirmado"],
): Promise<Intervalo[]> {
  const { data, error } = await admin
    .from("agendamento_dias")
    .select("inicio, duracao_min, agendamento:agendamentos!inner(provider_id, client_id, status, request_id, pedido:service_requests(status))")
    .eq(`agendamento.${ponta}`, pessoaId)
    .in("agendamento.status", status)
    .neq("agendamento.request_id", excetoRequestId)
    .gte("inicio", new Date(Date.now() - 86_400_000).toISOString());
  if (error) throw new Error(`agenda de ${ponta}: ${error.message}`);
  const um = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x);
  return ((data ?? []) as any[])
    // serviço já encerrado não ocupa mais o horário
    .filter((d) => !["concluido", "cancelado"].includes(um<any>(um<any>(d.agendamento)?.pedido)?.status))
    .map((d) => intervaloDe(d.inicio, d.duracao_min));
}

/** As duas agendas que uma data nova precisa respeitar. */
async function agendaDosDois(admin: Admin, providerId: string, clientId: string, excetoRequestId: string, status?: string[]) {
  const [profissional, cliente] = await Promise.all([
    compromissosDe(admin, "provider_id", providerId, excetoRequestId, status),
    compromissosDe(admin, "client_id", clientId, excetoRequestId, status),
  ]);
  return { profissional, cliente };
}

/** Mensagem do primeiro choque, dita para quem está marcando — ou null se está livre. */
function mensagemDeChoque(
  dias: DiaEntrada[],
  agenda: { profissional: Intervalo[]; cliente: Intervalo[] },
  souCliente: boolean,
): string | null {
  const [minha, dela, outro] = souCliente
    ? [agenda.cliente, agenda.profissional, "O profissional"]
    : [agenda.profissional, agenda.cliente, "O cliente"];
  for (const d of dias) {
    const alvo = intervaloDe(d.inicio, d.duracaoMin);
    const quem = choqueCom(alvo, minha) ? "Você" : choqueCom(alvo, dela) ? outro : null;
    if (quem) return `${quem} já tem um serviço nesse horário (${rotuloDia(d.inicio)}).`;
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
 * Horários das DUAS pontas que o compositor mostra como ocupados (só o
 * horário — nada de título, pessoa ou endereço de outro serviço). `meu` diz se
 * o compromisso é de quem está marcando.
 */
export async function horariosOcupados(
  requestId: string,
  providerId?: string,
): Promise<{ ok: boolean; ocupados?: { inicio: string; fim: string; meu: boolean }[]; bloqueados?: string[] }> {
  const uid = await quemChama();
  if (!uid) return { ok: false };
  const admin = createAdminClient();
  const p = await papelNoPedido(admin, uid, requestId, providerId);
  if ("erro" in p) return { ok: false };
  let agenda;
  try {
    agenda = await agendaDosDois(admin, p.providerId, p.req.client_id, requestId);
  } catch (e) {
    // aqui é só o aviso antecipado; quem barra de verdade é o proporDatas
    console.error("[agenda] horariosOcupados:", (e as Error).message);
    return { ok: false };
  }
  const { data: ind } = await admin
    .from("agenda_indisponivel")
    .select("dia")
    .eq("provider_id", p.providerId)
    .gte("dia", partesBR(new Date()).ymd);
  const saida = (l: Intervalo[], meu: boolean) =>
    l.map((o) => ({ inicio: new Date(o.inicio).toISOString(), fim: new Date(o.fim).toISOString(), meu }));
  return {
    ok: true,
    ocupados: [...saida(agenda.cliente, p.souCliente), ...saida(agenda.profissional, !p.souCliente)],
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

  // A agenda é conferida ANTES de abrir a conversa: data recusada não deixa rastro.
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

  // "não deixar marcar serviços no mesmo horário" — nem de um lado, nem do outro
  try {
    const choque = mensagemDeChoque(v.dias, await agendaDosDois(admin, providerId, req.client_id, req.id), souCliente);
    if (choque) return { ok: false, error: `${choque} Escolha outro horário.` };
  } catch (e) {
    console.error("[agenda] proporDatas:", (e as Error).message);
    return { ok: false, error: "Não foi possível conferir a agenda. Tente de novo." };
  }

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
    try {
      const choque = mensagemDeChoque(
        ds.map((d) => ({ inicio: d.inicio, duracaoMin: d.duracao_min })),
        await agendaDosDois(admin, ag.provider_id, ag.client_id, ag.request_id, ["confirmado"]),
        uid === ag.client_id,
      );
      if (choque) return { ok: false, error: `${choque} Peça outra data.` };
    } catch (e) {
      console.error("[agenda] responderDatas:", (e as Error).message);
      return { ok: false, error: "Não foi possível conferir a agenda. Tente de novo." };
    }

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
