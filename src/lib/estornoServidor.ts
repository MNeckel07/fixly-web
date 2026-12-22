import "server-only";
import type { createAdminClient } from "@/lib/supabase/server";
import { hasPerm } from "@/lib/permissions";
import { refundCharge, refundedSoFar, releaseEscrow } from "@/lib/gateway";
import { contaDoEstorno } from "@/lib/estorno";
import { settlementDate, type PayMethod } from "@/lib/pricing";
import { avisarEstorno } from "@/lib/avisoCancelamento";
import { notifySealChanges } from "@/app/(app)/app/notify.actions";

/** Trava esquecida (servidor caiu no meio): depois disto outra tentativa assume. */
const TRAVA_MS = 2 * 60_000;
const CENTAVO = 0.009;

export type PedidoDeEstorno = {
  requestId: string;
  /** Quanto volta ao cliente. Zero = tudo do profissional. */
  valor: number;
  /** O que foi apurado — fica na denúncia; as partes não veem. */
  motivo?: string;
  reportId?: string;
};

/**
 * ESTORNO PELO PAINEL — decide um valor que está RETIDO: devolve ao cliente
 * tudo ou parte, e o resto vai para o profissional (Cancelamento, itens 3.4, 8 e 9).
 *
 * A ordem é a segurança:
 *   1. TRAVA no banco (só passa quem a pega) — duas pessoas não estornam junto;
 *   2. pergunta ao gateway quanto JÁ voltou — se a tentativa anterior caiu
 *      depois de o dinheiro sair, agora só registra, não devolve de novo;
 *   3. gateway; 4. pagamento; 5. serviço; 6. denúncia; 7. avisos.
 * Falhou no gateway: solta a trava e nada muda.
 *
 * ⚠️ Roda no serviço do SITE (rota /api/pagamentos/estorno): o painel, por
 * decisão de segurança (docs/10), não tem as credenciais do gateway.
 */
export async function decidirValorRetido(
  admin: ReturnType<typeof createAdminClient>,
  /** Já autenticado por quem chama; papel e permissão são conferidos AQUI. */
  userId: string,
  input: PedidoDeEstorno,
): Promise<{ ok: boolean; error?: string }> {
  const { data: eu } = await admin
    .from("profiles")
    .select("role, active, permissions")
    .eq("id", userId)
    .maybeSingle();
  if (eu?.role !== "admin" || eu.active === false || !hasPerm(eu.permissions, "denuncias")) {
    return { ok: false, error: "Acesso restrito" };
  }

  const motivo = input.motivo?.trim() ?? "";
  if (!Number.isFinite(input.valor) || input.valor < 0) return { ok: false, error: "Valor inválido." };
  if (input.reportId) {
    if (motivo.length < 5) return { ok: false, error: "Escreva o que foi apurado." };
    const { data: rep } = await admin
      .from("reports")
      .select("request_id")
      .eq("id", input.reportId)
      .maybeSingle();
    if (!rep || rep.request_id !== input.requestId) return { ok: false, error: "A denúncia não é deste serviço." };
  }

  const { data: req } = await admin
    .from("service_requests")
    .select("id, client_id, provider_id, status, provider_done_at")
    .eq("id", input.requestId)
    .maybeSingle();
  if (!req) return { ok: false, error: "Serviço não encontrado." };

  const { data: linhas, error: lerErr } = await admin
    .from("payments")
    .select("id, amount, provider_net, advance_amount, advance_released_at, method, gateway, gateway_id, refund_started_at")
    .eq("request_id", req.id)
    .eq("status", "retido")
    .order("created_at", { ascending: false })
    .limit(1);
  if (lerErr) return { ok: false, error: "Não foi possível consultar o pagamento." };
  const pay = linhas?.[0];
  if (!pay) return { ok: false, error: "Este serviço não tem valor retido." };

  const conta = contaDoEstorno(pay, input.valor);
  if (input.valor > conta.maximo + CENTAVO) return { ok: false, error: "O valor passa do que está retido." };
  if (conta.estorno === 0 && (input.reportId || req.status !== "cancelado")) {
    return { ok: false, error: "Informe quanto volta para o cliente." };
  }

  // ── 1) trava ──
  const anterior = pay.refund_started_at as string | null;
  if (anterior && Date.now() - new Date(anterior).getTime() < TRAVA_MS) {
    return { ok: false, error: "Já existe um estorno em andamento neste serviço." };
  }
  const agora = new Date();
  const pegar = admin
    .from("payments")
    .update({ refund_started_at: agora.toISOString() })
    .eq("id", pay.id)
    .eq("status", "retido");
  const { data: trava, error: travaErr } = await (anterior
    ? pegar.eq("refund_started_at", anterior)
    : pegar.is("refund_started_at", null)
  ).select("id");
  if (travaErr || !trava?.length) return { ok: false, error: "Já existe um estorno em andamento neste serviço." };

  // ── 2 e 3) gateway ──
  const simulado = pay.gateway === "mock";
  try {
    if (!simulado) {
      if (!pay.gateway_id) throw new Error("cobrança sem identificação no gateway");
      const id = pay.gateway_id as string;
      const jaVoltou = await refundedSoFar(id);
      if (jaVoltou > conta.estorno + CENTAVO) {
        throw new Error(`o gateway já devolveu R$ ${jaVoltou.toFixed(2).replace(".", ",")}, mais do que o valor informado`);
      }
      const falta = Math.round((conta.estorno - jaVoltou) * 100) / 100;
      if (falta > CENTAVO) {
        const tudo = jaVoltou === 0 && falta >= Number(pay.amount) - CENTAVO;
        await refundCharge(id, tudo ? undefined : falta);
      }
      if (!conta.integral) await releaseEscrow(id);
    }
  } catch (e) {
    await admin.from("payments").update({ refund_started_at: null }).eq("id", pay.id).eq("status", "retido");
    return { ok: false, error: "Não foi possível estornar: " + (e instanceof Error ? e.message : String(e)) };
  }

  // ── 4) pagamento ──
  const comum = {
    refunded_amount: conta.estorno,
    retained_amount: conta.retido,
    refunded_at: agora.toISOString(),
    refunded_by: userId,
    cancel_stage: "estorno_painel",
  };
  const { data: gravado, error: payErr } = await admin
    .from("payments")
    .update(
      conta.integral
        ? { ...comum, status: "reembolsado" }
        : {
            ...comum,
            status: "liberado",
            provider_net: conta.liquidoProfissional,
            released_at: agora.toISOString(),
            available_at: settlementDate((pay.method as PayMethod) ?? "pix", agora).toISOString(),
          },
    )
    .eq("id", pay.id)
    .eq("status", "retido")
    .select("id");
  if (payErr || !gravado?.length) {
    // a trava fica: a próxima tentativa vê no gateway que o dinheiro já voltou
    console.error("[estorno] devolvido e NÃO registrado", { paymentId: pay.id, erro: payErr?.message });
    return { ok: false, error: "O gateway aceitou, mas o registro falhou. Aguarde 2 minutos e repita com o mesmo valor." };
  }

  // ── 5) serviço ── parcial em serviço terminado = aprovado com abatimento
  const avisos: string[] = [];
  if (!["concluido", "cancelado"].includes(req.status)) {
    const concluir = !conta.integral && !!req.provider_done_at;
    const { error } = await admin
      .from("service_requests")
      .update(
        concluir
          ? { status: "concluido" }
          : { status: "cancelado", cancel_stage: "estorno_painel", cancel_reason: "Estorno aprovado pela equipe Fixly." },
      )
      .eq("id", req.id);
    if (error) avisos.push(`serviço não encerrado (${error.message})`);
    else if (concluir) await notifySealChanges().catch((e) => console.error("[estorno] selo:", e));
  }

  // ── 6) denúncia ──
  if (input.reportId) {
    const { error } = await admin
      .from("reports")
      .update({ status: "resolvida", resolution: motivo, handled_by: userId, handled_at: agora.toISOString() })
      .eq("id", input.reportId);
    if (error) avisos.push(`denúncia não encerrada (${error.message})`);
  }

  // ── 7) as duas partes são comunicadas (Cancelamento, 9) ──
  await avisarEstorno(admin, { ...req, estorno: conta.estorno, liquido: conta.liquidoProfissional, method: pay.method }).catch(
    (e) => console.error("[estorno] aviso:", e),
  );

  return avisos.length ? { ok: false, error: "Valor decidido, mas: " + avisos.join("; ") } : { ok: true };
}
