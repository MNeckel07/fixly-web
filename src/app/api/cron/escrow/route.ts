import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { releaseEscrow } from "@/lib/gateway";
import { sendEmailBestEffort, serviceNotificationEmailHtml } from "@/lib/email";
import {
  AUTO_RELEASE_DAYS,
  AUTO_RELEASE_WARN_DAYS,
  settlementDate,
  brl,
  type PayMethod,
} from "@/lib/pricing";
import { avisarConclusao, diaMes, ETAPAS_ABERTAS, prazoDeAprovacao, prazoEncerrado } from "@/lib/avisoConclusao";
import { notifySealChanges } from "@/app/(app)/app/notify.actions";
import { siteUrl } from "@/lib/appRole";

/**
 * LIBERAÇÃO AUTOMÁTICA DO ESCROW (chamado pelo `pg_cron`, migração 0032)
 * ======================================================================
 *
 * O buraco que isto fecha: só o contratante conclui o serviço, e concluir é o
 * que libera o dinheiro. Se ele simplesmente some — e some —, o profissional
 * trabalhou, marcou concluído e **nunca recebe**. Não havia nenhuma saída: o
 * valor ficava `retido` indefinidamente.
 *
 * POR QUE UM ENDPOINT, E NÃO SQL PURO
 * -----------------------------------
 * A liberação de verdade acontece no gateway (`releaseEscrow` → Mercado Pago).
 * Reescrever isso em PL/pgSQL criaria um SEGUNDO lugar que mexe em dinheiro,
 * com regra de negócio duplicada e destinada a divergir. Aqui o cron só puxa o
 * gatilho; o caminho do dinheiro continua sendo um só, o mesmo do
 * `approveService`.
 *
 * SEGURANÇA
 * ---------
 * Exige `Authorization: Bearer <CRON_SECRET>`. Sem a variável no servidor,
 * responde **503** e não faz nada — o mesmo padrão das rotas de carteira: é
 * melhor não funcionar de forma visível do que funcionar sem proteção.
 *
 * Ainda assim, a rota foi desenhada para ser **inofensiva se acionada**: ela é
 * idempotente e travada no tempo. Só toca em serviço cujo prazo JÁ venceu, e
 * um serviço já concluído nunca é reprocessado. Disparar a rota antes da hora
 * não antecipa a liberação de ninguém.
 *
 * O guard do banco (`guard_request_changes`, 0022) exige que quem conclui seja
 * o contratante — mas ele abre exceção para `auth.uid() is null`, que é o
 * contexto do `createAdminClient()`. Por isso aqui não é preciso mexer no GUC
 * de bypass.
 */

export const dynamic = "force-dynamic";

const DIA_MS = 86_400_000;

type Alvo = {
  id: string;
  client_id: string;
  no_charge: boolean | null;
  provider_done_at: string;
  category: { name: string } | { name: string }[] | null;
};

function nomeCategoria(c: Alvo["category"]) {
  return (Array.isArray(c) ? c[0] : c)?.name ?? "serviço";
}

async function contatoDe(admin: ReturnType<typeof createAdminClient>, id: string) {
  const { data: prof } = await admin.from("profiles").select("full_name").eq("id", id).maybeSingle();
  const { data: priv } = await admin.from("profiles_private").select("email").eq("id", id).maybeSingle();
  if (!prof || !priv?.email) return null;
  return { name: prof.full_name as string, email: priv.email as string };
}

export async function POST(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET não configurada no servidor." },
      { status: 503 },
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ ok: false, error: "Não autorizado" }, { status: 401 });
  }

  const admin = createAdminClient();
  const agora = new Date();

  let avisosDeConclusao = 0;
  let avisados = 0;
  let liberados = 0;
  let seguros = 0;
  const erros: string[] = [];

  /**
   * ⚠️ Até 21/12/2026 a busca era só por `status = 'aceito'`, mas o profissional
   * só consegue concluir em `em_andamento`: a rotina rodava todo dia, respondia
   * "ok" e nunca liberou nem avisou ninguém.
   */
  const { data: pendentes, error: buscaErr } = await admin
    .from("service_requests")
    .select("id, client_id, no_charge, provider_done_at, category:service_categories(name)")
    .in("status", ETAPAS_ABERTAS)
    .not("provider_done_at", "is", null);
  if (buscaErr) return NextResponse.json({ ok: false, error: buscaErr.message }, { status: 500 });

  for (const req of (pendentes ?? []) as Alvo[]) {
    try {
      /* ── 1) O cliente foi avisado da conclusão? O prazo conta DAÍ. ── */
      const avisadoEm = await avisarConclusao(admin, req.id);
      if (!avisadoEm) {
        erros.push(`conclusão ${req.id}: não foi possível avisar o cliente`);
        continue;
      }
      if (avisadoEm.getTime() >= agora.getTime()) avisosDeConclusao++;
      const dias = (agora.getTime() - avisadoEm.getTime()) / DIA_MS;
      if (dias < AUTO_RELEASE_WARN_DAYS) continue;

      /* ── 2) Denúncia do cliente em análise segura o dinheiro (Cancelamento, item 8) ── */
      const { data: denuncias, error: denErr } = await admin
        .from("reports")
        .select("id")
        .eq("request_id", req.id)
        .eq("reporter_id", req.client_id)
        .in("status", ["aberta", "em_analise"])
        .limit(1);
      if (denErr) throw new Error(`denúncias: ${denErr.message}`);
      if (denuncias?.length) {
        seguros++;
        continue;
      }

      // tentativa abandonada/estornada não conta (0041)
      const { data: pagamentos, error: payErr } = await admin
        .from("payments")
        .select("id, gateway_id, method, status, amount, refund_started_at")
        .eq("request_id", req.id)
        .not("status", "in", "(reembolsado,cancelado)")
        .order("created_at", { ascending: false })
        .limit(1);
      if (payErr) throw new Error(`pagamento: ${payErr.message}`);
      const pay = pagamentos?.[0];
      if (pay?.refund_started_at) {
        seguros++; // estorno pelo painel em andamento
        continue;
      }

      /* ── 3) LEMBRETE do 5º dia, uma vez por conclusão ── */
      if (!prazoEncerrado(avisadoEm, agora)) {
        if (pay?.status !== "retido") continue;
        const kind = `escrow_aviso_${new Date(req.provider_done_at).getTime()}`;
        const { data: jaAvisado } = await admin
          .from("notification_log")
          .select("id")
          .eq("profile_id", req.client_id)
          .eq("kind", kind)
          .eq("ref_id", req.id)
          .limit(1);
        if ((jaAvisado ?? []).length) continue;
        const cliente = await contatoDe(admin, req.client_id);
        if (!cliente) continue;
        await sendEmailBestEffort({
          to: cliente.email,
          subject: "Confirme o serviço no Fixly — liberação automática em breve",
          html: serviceNotificationEmailHtml({
            name: cliente.name,
            title: "Seu serviço está aguardando confirmação",
            lead:
              `O profissional marcou como concluído o seu serviço de <b>${nomeCategoria(req.category)}</b>, ` +
              `e você ainda não confirmou. Depois de <b>${diaMes(prazoDeAprovacao(avisadoEm))}</b> o pagamento é liberado automaticamente para ele. ` +
              `Se algo não saiu como combinado, abra o serviço e fale com o profissional ou registre uma denúncia antes disso.`,
            highlight: pay.amount ? brl(Number(pay.amount)) : undefined,
            cta: "Conferir o serviço",
            url: `${siteUrl()}/app/contratante/servico/${req.id}`,
          }),
        });
        await admin.from("notification_log").insert({ profile_id: req.client_id, kind, ref_id: req.id });
        avisados++;
        continue;
      }

      /* ── 4) LIBERAÇÃO, passado o último dia do prazo ──
         Mesma sequência do `approveService`: solta no gateway, marca o pagamento
         e só então conclui o serviço. A ordem importa — concluir primeiro e
         falhar no gateway deixaria um serviço fechado com dinheiro preso. */
      if (!req.no_charge && !["retido", "liberado"].includes(pay?.status ?? "")) {
        erros.push(`liberação ${req.id}: serviço sem pagamento confirmado`);
        continue;
      }
      if (pay?.status === "retido") {
        if (pay.gateway_id) await releaseEscrow(pay.gateway_id);
        const quando = new Date();
        // por `id`: liberar por `request_id` promoveria junto as tentativas
        // abandonadas do mesmo pedido, criando saldo do nada (0041)
        const { error: libErr } = await admin
          .from("payments")
          .update({
            status: "liberado",
            released_at: quando.toISOString(),
            available_at: settlementDate((pay.method as PayMethod) ?? "pix", quando).toISOString(),
          })
          .eq("id", pay.id);
        if (libErr) throw new Error(`pagamento não marcado: ${libErr.message}`);
      }

      const { error: fimErr } = await admin.from("service_requests").update({ status: "concluido" }).eq("id", req.id);
      if (fimErr) throw new Error(`serviço não concluído: ${fimErr.message}`);
      liberados++;

      const cliente = await contatoDe(admin, req.client_id);
      if (cliente) {
        await sendEmailBestEffort({
          to: cliente.email,
          subject: "Serviço concluído automaticamente no Fixly",
          html: serviceNotificationEmailHtml({
            name: cliente.name,
            title: "Serviço concluído automaticamente",
            lead:
              `Passaram-se ${AUTO_RELEASE_DAYS} dias desde o aviso de conclusão do seu serviço de ` +
              `<b>${nomeCategoria(req.category)}</b> sem confirmação, então ele foi aprovado${req.no_charge ? "" : " e o pagamento foi liberado para o profissional"}. ` +
              `Se houve algum problema com o serviço, fale com a gente pelo suporte.`,
            cta: "Ver o serviço",
            url: `${siteUrl()}/app/contratante/servico/${req.id}`,
          }),
        });
      }
    } catch (e: any) {
      erros.push(`${req.id}: ${e?.message ?? e}`);
    }
  }
  if (erros.length) console.error("[escrow]", erros.join(" | "));

  /**
   * Concluir recalcula a nota do profissional (trigger `on_request_completed`),
   * e é aí que o Selo Fixly entra ou cai. Mesmo motivo do `approveService`:
   * o Postgres não manda e-mail sozinho, então o aviso sai daqui.
   */
  if (liberados > 0) {
    try {
      await notifySealChanges();
    } catch (e: any) {
      erros.push(`selo: ${e?.message ?? e}`);
    }
  }

  return NextResponse.json(
    { ok: true, at: agora.toISOString(), avisosDeConclusao, avisados, liberados, seguros, erros },
    { headers: { "Cache-Control": "no-store" } },
  );
}
