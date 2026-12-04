import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendEmailBestEffort, serviceNotificationEmailHtml } from "@/lib/email";
import { LEMBRETES_PADRAO, diaCurto, horaCurta, linkMapa, partesBR, somaDias } from "@/lib/agenda";
import { siteUrl } from "@/lib/appRole";

/**
 * LEMBRETES DO FIXLY CALENDAR (chamado pelo `pg_cron`, migração 0043)
 * ===================================================================
 *
 * Roda a cada 10 min das 6h às 23h50 de Brasília (a janela do keep-alive).
 * Para cada DIA de agendamento CONFIRMADO ainda por vir, e para cada uma das
 * duas pontas, vê quais lembretes dela já venceram e ainda não saíram.
 *
 * Canal: e-mail. O PDF pede "push se a pessoa usa o app; e-mail se não usa" —
 * o Fixly ainda não tem push, então hoje é sempre e-mail (o usuário não
 * escolhe nada, como o PDF quer).
 *
 * REGRAS QUE EVITAM LEMBRETE BOBO
 *  • Vários vencidos de uma vez (ex.: confirmou ontem à noite um serviço de
 *    hoje cedo: "2 dias" e "1 dia" já passaram) → sai SÓ o mais próximo do
 *    serviço, e todos ficam marcados como enviados.
 *  • Madrugada: o cron dorme das 0h às 6h. Na última rodada da noite (a partir
 *    das 23h40) a rota antecipa o que venceria até as 6h10 — melhor o
 *    "Amanhã às 6h30" chegar às 23h40 do que depois do horário.
 *  • O texto é montado pela distância REAL até o serviço, não pelo nome do
 *    lembrete: "Em 1 hora", "Hoje às 14h", "Amanhã às 8h".
 *
 * Mesma segurança da rota do escrow: `Authorization: Bearer <CRON_SECRET>`,
 * 503 sem a variável, e idempotente (a tabela `agenda_lembretes_enviados`
 * tem chave em dia + usuário + lembrete).
 */

export const dynamic = "force-dynamic";

const MIN = 60_000;

/** Até quando antecipar nesta rodada (ver "Madrugada" acima). */
function horizonte(agora: Date): number {
  const { h, m, ymd } = partesBR(agora);
  if (h * 60 + m >= 23 * 60 + 40) {
    return new Date(`${somaDias(ymd, 1)}T06:10:00-03:00`).getTime();
  }
  return agora.getTime() + 10 * MIN;
}

function textoDoLembrete(inicio: string, agora: Date, titulo: string, endereco: string | null) {
  const falta = new Date(inicio).getTime() - agora.getTime();
  const hoje = partesBR(agora).ymd;
  const dia = partesBR(inicio).ymd;
  let quando: string;
  if (falta <= 90 * MIN) {
    const min = Math.max(5, Math.round(falta / MIN / 5) * 5);
    quando = min >= 55 ? "Em 1 hora" : `Em ${min} min`;
  } else if (dia === hoje) quando = `Hoje às ${horaCurta(inicio)}`;
  else if (dia === somaDias(hoje, 1)) quando = `Amanhã às ${horaCurta(inicio)}`;
  else quando = `${diaCurto(inicio)} às ${horaCurta(inicio)}`;
  return { quando, linha: `${quando}: ${titulo}${endereco ? ` - ${endereco}` : ""}`, perto: falta <= 3 * 60 * MIN };
}

export async function POST(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) {
    return NextResponse.json({ ok: false, error: "CRON_SECRET não configurada no servidor." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ ok: false, error: "Não autorizado" }, { status: 401 });
  }

  const admin = createAdminClient();
  const agora = new Date();
  const ate = horizonte(agora);
  // o maior lembrete é 2 dias: nada além disso pode vencer agora
  const janelaFim = new Date(ate + 2880 * MIN).toISOString();

  const { data: dias, error } = await admin
    .from("agendamento_dias")
    .select(
      "id, inicio, agendamento:agendamentos!inner(id, titulo, status, provider_id, client_id, request_id, pedido:service_requests(status, address))",
    )
    .gt("inicio", agora.toISOString())
    .lte("inicio", janelaFim)
    .eq("agendamento.status", "confirmado");
  if (error) {
    console.error("[cron agenda]", error.message);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const lista = ((dias ?? []) as any[]).filter((d) => {
    const ag = Array.isArray(d.agendamento) ? d.agendamento[0] : d.agendamento;
    const ped = ag && (Array.isArray(ag.pedido) ? ag.pedido[0] : ag.pedido);
    return ag && !["concluido", "cancelado"].includes(ped?.status);
  });
  if (lista.length === 0) return NextResponse.json({ ok: true, enviados: 0 });

  const agIds = [...new Set(lista.map((d) => (Array.isArray(d.agendamento) ? d.agendamento[0] : d.agendamento).id))];
  const diaIds = lista.map((d) => d.id);
  const [{ data: prefs }, { data: enviados }] = await Promise.all([
    admin.from("agendamento_lembretes").select("agendamento_id, user_id, offsets_min").in("agendamento_id", agIds),
    admin.from("agenda_lembretes_enviados").select("dia_id, user_id, offset_min").in("dia_id", diaIds),
  ]);
  const pref = new Map<string, number[]>();
  for (const p of (prefs ?? []) as any[]) pref.set(`${p.agendamento_id}:${p.user_id}`, p.offsets_min ?? []);
  const ja = new Set(((enviados ?? []) as any[]).map((e) => `${e.dia_id}:${e.user_id}:${e.offset_min}`));

  // contatos só de quem vai receber algo
  type Envio = { diaId: string; userId: string; offsets: number[]; inicio: string; titulo: string; endereco: string | null; papel: "prestador" | "contratante"; requestId: string };
  const fila: Envio[] = [];
  for (const d of lista) {
    const ag = Array.isArray(d.agendamento) ? d.agendamento[0] : d.agendamento;
    const ped = Array.isArray(ag.pedido) ? ag.pedido[0] : ag.pedido;
    const inicioMs = new Date(d.inicio).getTime();
    for (const [userId, papel] of [
      [ag.provider_id, "prestador"],
      [ag.client_id, "contratante"],
    ] as const) {
      const offsets = pref.get(`${ag.id}:${userId}`) ?? LEMBRETES_PADRAO;
      const vencidos = offsets.filter((o) => inicioMs - o * MIN <= ate && !ja.has(`${d.id}:${userId}:${o}`));
      if (vencidos.length) {
        fila.push({ diaId: d.id, userId, offsets: vencidos, inicio: d.inicio, titulo: ag.titulo, endereco: ped?.address ?? null, papel, requestId: ag.request_id });
      }
    }
  }
  if (fila.length === 0) return NextResponse.json({ ok: true, enviados: 0 });

  const ids = [...new Set(fila.map((f) => f.userId))];
  const [{ data: perfis }, { data: priv }] = await Promise.all([
    admin.from("profiles").select("id, full_name").in("id", ids),
    admin.from("profiles_private").select("id, email").in("id", ids),
  ]);
  const nome = new Map(((perfis ?? []) as any[]).map((p) => [p.id, p.full_name as string]));
  const email = new Map(((priv ?? []) as any[]).map((p) => [p.id, p.email as string]));

  let enviadosAgora = 0;
  for (const f of fila) {
    // marca ANTES de mandar: rodada concorrente não repete (a chave barra o 2º insert)
    const { error: marcaErr } = await admin
      .from("agenda_lembretes_enviados")
      .insert(f.offsets.map((o) => ({ dia_id: f.diaId, user_id: f.userId, offset_min: o })));
    if (marcaErr) continue;

    const para = email.get(f.userId);
    if (!para || para.endsWith(".invalid")) continue;
    const t = textoDoLembrete(f.inicio, agora, f.titulo, f.endereco);
    const urlAgenda =
      f.papel === "prestador" ? `${siteUrl()}/app/prestador/calendario` : `${siteUrl()}/app/contratante/servico/${f.requestId}`;
    await sendEmailBestEffort({
      to: para,
      subject: t.linha.slice(0, 140),
      html: serviceNotificationEmailHtml({
        name: nome.get(f.userId) ?? "",
        title: `${t.quando}: ${f.titulo}`,
        lead: t.linha,
        // 1 hora antes: o atalho que importa é o mapa (PDF, pág. 2)
        cta: t.perto && f.endereco ? "Abrir no mapa" : "Ver na agenda",
        url: t.perto && f.endereco ? linkMapa(f.endereco) : urlAgenda,
      }),
    });
    enviadosAgora++;
  }

  return NextResponse.json({ ok: true, enviados: enviadosAgora });
}
