"use server";

import { avisarCancelamentoPeloCliente } from "@/lib/avisoCancelamento";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { createEscrowCharge, releaseEscrow, releaseAdvance, refundCharge, fetchChargeStatus, findChargeByReference, cancelCharge, isGatewaySandbox } from "@/lib/gateway";
import { currentCustomerId, saveCard } from "@/app/(app)/app/contratante/cards.actions";
import { notifySealChanges } from "@/app/(app)/app/notify.actions";
import { revalidatePath } from "next/cache";
import { registrarAceite } from "@/app/(app)/legal/aceite.actions";
import { paymentBreakdown, settlementDate, providerNet, type PayMethod, type PaymentBreakdown } from "@/lib/pricing";
import {
  contaDoCancelamento,
  prazoDoReembolso,
  type ContaCancelamento,
  type MotivoCancelamento,
} from "@/lib/cancellation";

export interface PayResult {
  ok: boolean;
  error?: string;
  status?: "retido" | "pendente" | "recusado";
  breakdown?: PaymentBreakdown;
  /** PIX: copia-e-cola + imagem do QR (o valor só é confirmado no webhook). */
  pixQrCode?: string;
  pixQrCodeBase64?: string;
  pixExpiresAt?: string;
  /** Carteira (Stripe): o navegador confirma com a digital usando este segredo. */
  clientSecret?: string;
  detail?: string;
}

/**
 * Estado da cobrança + o copia-e-cola, quando ainda houver Pix a pagar.
 *
 * O código do Pix viaja junto de propósito: é o que permite a tela se
 * reconstruir depois que o cliente sai e volta (ver `checkPaymentStatus`).
 */
export interface PaymentStatusResult {
  status: "retido" | "pendente" | "recusado" | "desconhecido";
  pixQrCode?: string;
  pixQrCodeBase64?: string;
  pixExpiresAt?: string;
}

/**
 * A linha de pagamento QUE VALE para este pedido.
 *
 * Desde a 0041 um pedido pode ter várias linhas: tentativas abandonadas ao
 * trocar de meio de pagamento (`cancelado`) e estornos (`reembolsado`). Todo
 * lugar que perguntava "qual é o pagamento deste pedido?" usava
 * `.maybeSingle()`, que com duas linhas devolve ERRO e um `null` silencioso —
 * e aí a liberação do escrow simplesmente não acontecia, sem aviso nenhum.
 *
 * Uma função só, para que a resposta seja a mesma em todos eles.
 */
async function pagamentoVigente<T extends string>(
  admin: ReturnType<typeof createAdminClient>,
  requestId: string,
  colunas: T,
) {
  const { data, error } = await admin
    .from("payments")
    .select(colunas)
    .eq("request_id", requestId)
    .not("status", "in", "(reembolsado,cancelado)")
    .order("created_at", { ascending: false })
    .limit(1);
  // sem isto, uma consulta QUEBRADA passa por "este pedido não tem pagamento"
  // — e o escrow simplesmente não é liberado, sem uma linha dizendo por quê
  if (error) {
    console.error("[pagamento] não foi possível ler a cobrança do pedido", {
      requestId,
      erro: error.message,
      dica: "migração 0041 aplicada? o enum payment_status precisa ter 'cancelado'",
    });
    throw new Error("Não foi possível consultar o pagamento deste serviço.");
  }
  return (data?.[0] ?? null) as any;
}

/** Dados do cartão tokenizado pelo Checkout Bricks (nunca o número do cartão). */
export interface CardPayload {
  token: string;
  installments?: number;
  paymentMethodId?: string;
  issuerId?: string;
  payerDocument?: string;
  /** Pagamento com cartão JÁ salvo (o token veio de cardId + CVV). */
  savedCardId?: string;
  /**
   * Segundo token, gerado só para guardar o cartão na carteira. Existe porque o
   * token do MP é de uso único: o da cobrança morre na cobrança.
   */
  saveCardToken?: string;
}

/**
 * Processa o pagamento. O VALOR é derivado no servidor (a partir da proposta
 * aceita ou do preço do pedido) — NUNCA confiando em valor vindo do cliente.
 * A escrita na tabela de pagamentos usa a chave de servidor (RLS bloqueia o
 * cliente de escrever pagamentos diretamente).
 *
 * Cartão: o navegador manda só o TOKEN do Checkout Bricks — o número do cartão
 * nunca passa pelo nosso servidor.
 */
export async function processPayment(
  requestId: string,
  method: PayMethod,
  card?: CardPayload,
): Promise<PayResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select("id, client_id, provider_id, description, estimated_price, final_price, travel_fee, advance_pct")
    .eq("id", requestId)
    .single();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };

  // Fixly 16: o resumo da contratação (ResumoContratacao) foi exibido e a
  // pessoa apertou "Pagar" — registra o aceite com o pedido. Nunca bloqueia.
  await registrarAceite("contratacao", requestId).catch((e) => console.error("[aceite] contratação:", e));

  const admin = createAdminClient();

  /**
   * Não cobra duas vezes o mesmo pedido — sem trancar quem ainda não pagou.
   *
   * ⚠️ `limit(1)` em vez de `maybeSingle()`: o `maybeSingle` devolve ERRO
   * quando encontra mais de uma linha, e o erro aqui era descartado — duas
   * tentativas de pagamento no mesmo pedido faziam a trava sumir justamente
   * no caso em que ela mais importa. Ordenado por `created_at desc` porque
   * quem manda é a tentativa mais recente.
   *
   * 🔴 O BECO SEM SAÍDA (relato do dono, 25/09/2026 — ver migração 0041).
   *
   * Esta trava recusava QUALQUER tentativa enquanto existisse linha diferente
   * de `reembolsado`, inclusive uma `pendente` que ninguém pagou. Junto com o
   * QR que vivia só no `useState` da aba, o resultado era um pedido morto:
   * gerou o Pix, saiu da tela, perdeu o código — e não podia gerar outro nem
   * trocar para cartão ("Este serviço já tem um pagamento em andamento").
   *
   * A regra certa distingue PAGO de PENDENTE:
   *   • pago (`retido`/`liberado`) → nada a fazer, a tela só precisa atualizar;
   *   • pendente → pergunta ao gateway antes de qualquer coisa (pode ter sido
   *     pago agora), e só então abandona a cobrança velha para abrir a nova.
   */
  const { data: existentes } = await admin
    .from("payments")
    .select("id, status, gateway_status, gateway_id")
    .eq("request_id", requestId)
    .not("status", "in", "(reembolsado,cancelado)")
    .order("created_at", { ascending: false })
    .limit(1);
  const existing = existentes?.[0];

  if (existing && existing.gateway_status !== "recusado") {
    if (existing.status === "retido" || existing.status === "liberado") {
      // já pago: devolve OK para a tela se atualizar sozinha em vez de
      // mostrar um erro para quem não fez nada de errado
      return { ok: true, status: "retido" };
    }

    /**
     * Pendente. ANTES de abandonar, pergunta ao gateway — o cliente pode ter
     * acabado de pagar o Pix em outro aparelho, e abandonar aqui criaria uma
     * segunda cobrança para um serviço já pago.
     */
    const live = existing.gateway_id ? await fetchChargeStatus(existing.gateway_id as string) : null;
    if (live?.status === "retido") {
      await admin
        .from("payments")
        .update({ status: "retido", gateway_status: "retido" })
        .eq("id", existing.id);
      await admin
        .from("service_requests")
        .update({ status: "a_caminho" })
        .eq("id", requestId)
        .eq("status", "aceito");
      return { ok: true, status: "retido" };
    }

    /**
     * Abandona a cobrança pendente — no gateway também, senão o BR Code velho
     * continua pagável e vira um segundo caminho de pagamento para o mesmo
     * serviço. Se o cancelamento falhar, PARA AQUI: é melhor pedir para o
     * cliente tentar de novo do que deixar dois QRs vivos.
     */
    const cancelada = existing.gateway_id ? await cancelCharge(existing.gateway_id as string) : true;
    if (!cancelada) {
      return {
        ok: false,
        error: "Não conseguimos encerrar a cobrança anterior. Aguarde alguns instantes e tente de novo.",
      };
    }
    const { error: erroCancel } = await admin
      .from("payments")
      .update({ status: "cancelado", gateway_status: "cancelado_pelo_cliente" })
      .eq("id", existing.id);
    if (erroCancel) {
      /**
       * A cobrança já morreu no gateway; se a linha não acompanhar, a trava
       * acima volta a barrar o cliente para sempre. Erro na cara, não no log.
       */
      console.error("[pagamento] cobrança cancelada no gateway e NÃO marcada", {
        requestId,
        paymentId: existing.id,
        erro: erroCancel.message,
      });
      return {
        ok: false,
        error: "Não foi possível encerrar a cobrança anterior. Avise o suporte.",
        detail: process.env.NODE_ENV === "production" ? undefined : erroCancel.message,
      };
    }
  }

  /**
   * Valor confiável: a proposta ACEITA (gerada no servidor) vale mais que
   * qualquer coisa vinda da tela.
   *
   * ⚠️ `proposals.price` é só o SERVIÇO — o frete mora em `travel_fee` desde a
   * 0036. Somar os dois aqui não é detalhe: sem isso o cliente pagaria só o
   * serviço e o frete que o profissional combinou sumiria da cobrança, sem
   * erro nenhum (o `final_price` do pedido já é a soma, mas quem manda nesta
   * linha é a proposta).
   */
  const { data: prop } = await supabase
    .from("proposals")
    .select("price, travel_fee")
    .eq("request_id", requestId)
    .eq("status", "aceita")
    .order("price", { ascending: true })
    .limit(1)
    .maybeSingle();
  const frete = Number(prop?.travel_fee ?? req.travel_fee ?? 0) || 0;
  const amount =
    prop?.price != null
      ? Number(prop.price)
      : req.final_price != null
        ? Math.max(Number(req.final_price) - frete, 0)
        : Number(req.estimated_price ?? 0);
  if (!amount || amount <= 0) return { ok: false, error: "Valor do serviço indefinido" };

  // Split: se o prestador conectou a conta dele no gateway, o MP divide na hora.
  let providerAccessToken: string | undefined;
  if (req.provider_id) {
    const { data: acct } = await admin
      .from("provider_gateway_accounts")
      .select("access_token, expires_at")
      .eq("provider_id", req.provider_id)
      .maybeSingle();
    if (acct?.access_token && (!acct.expires_at || new Date(acct.expires_at) > new Date())) {
      providerAccessToken = acct.access_token as string;
    }
  }

  const advancePct = Number(req.advance_pct ?? 0);

  // Cartão salvo: o pagador deixa de ser um e-mail e passa a ser o customer do
  // gateway — é ele quem "possui" o cartão tokenizado.
  const customerId = card?.savedCardId ? await currentCustomerId() : null;
  if (card?.savedCardId && !customerId) {
    return { ok: false, error: "Não foi possível usar o cartão salvo. Tente com um cartão novo." };
  }

  let charge;
  try {
    charge = await createEscrowCharge({
      amount,
      travelFee: frete,
      method,
      description: req.description ?? "Serviço Fixly",
      payerEmail: user.email ?? undefined,
      advancePct,
      externalReference: requestId,
      providerAccessToken,
      ...(card
        ? {
            cardToken: card.token,
            // 1 a 12 — o MP recusaria fora disso, mas não confiamos no navegador
            installments: Math.min(12, Math.max(1, Math.round(Number(card.installments) || 1))),
            paymentMethodId: card.paymentMethodId,
            issuerId: card.issuerId,
            payerDocument: card.payerDocument,
            ...(customerId ? { customerId } : {}),
          }
        : {}),
    });
  } catch (e: any) {
    return { ok: false, error: e.message };
  }

  /**
   * O cliente não vê nada sobre ambiente — o site é produto acabado. Mas o Pix
   * gerado com credencial `TEST-` é recusado pelo app do banco, e sem este
   * registro a equipe perde tempo procurando bug no código que está certo.
   */
  if (method === "pix" && isGatewaySandbox()) {
    console.warn(
      "[pagamento] Pix gerado com credencial de TESTE do Mercado Pago — o app do banco vai recusar este QR. Troque MP_ACCESS_TOKEN/NEXT_PUBLIC_MP_PUBLIC_KEY pelas de produção (APP_USR-).",
    );
  }

  if (charge.status === "recusado") {
    return { ok: false, error: "Pagamento recusado pela operadora.", detail: charge.gatewayStatusDetail };
  }

  /**
   * Guardar o cartão vem DEPOIS de a cobrança dar certo, e nunca derruba o
   * pagamento: se o MP recusar o segundo token, o serviço já está pago — o que
   * não pode é o cliente ver erro numa compra que funcionou.
   */
  // (aqui a cobrança recusada já retornou acima, então chegar neste ponto
  //  significa aprovada ou pendente)
  if (card?.saveCardToken) {
    await saveCard(card.saveCardToken);
  }

  const { breakdown } = charge;
  /**
   * ⚠️ ESTE INSERT NÃO PODE FALHAR CALADO (Fixly 12, 01/09/2026).
   *
   * A cobrança JÁ existe no gateway quando chegamos aqui — no Pix, o QR já foi
   * gerado e é pagável. Se a gravação falhar e nós devolvermos o QR assim
   * mesmo, o cliente paga um dinheiro que o Fixly não sabe que existe: sem
   * linha em `payments` não há `gateway_id`, e sem `gateway_id` nem o webhook
   * nem o polling conseguem sequer formular a pergunta.
   *
   * Foi o que aconteceu em produção: a tabela `payments` não recebia uma linha
   * desde 29/07 (as 14 que existiam eram todas `mock_`), e o Pix de teste do
   * dono entrou na conta do Mercado Pago sem deixar rastro nenhum aqui.
   */
  const { error: erroInsert } = await admin.from("payments").insert({
    request_id: requestId,
    amount: breakdown.amount,
    fee: breakdown.platformFee,
    gateway_fee: breakdown.gatewayFee,
    provider_net: breakdown.providerNet,
    advance_pct: breakdown.advancePct,
    advance_amount: breakdown.advanceAmount,
    advance_fee: breakdown.advanceFee,
    method,
    gateway: charge.gateway,
    gateway_id: charge.id,
    gateway_status: charge.status,
    split_mode: charge.splitMode,
    // 'retido' só quando o dinheiro entrou; PIX pendente fica aguardando webhook
    status: charge.status === "retido" ? "retido" : "pendente",
  });

  if (erroInsert) {
    console.error("[pagamento] cobrança criada no gateway e NÃO gravada", {
      requestId,
      gatewayId: charge.id,
      gateway: charge.gateway,
      erro: erroInsert.message,
    });
    /**
     * Não devolvemos o QR: mandar o cliente pagar agora seria criar o problema
     * de propósito. A cobrança fica no gateway e a reconciliação por
     * `external_reference` (em `checkPaymentStatus`) recupera se ele pagar
     * assim mesmo por outro caminho.
     */
    return {
      ok: false,
      error: "Não foi possível registrar a cobrança. Não pague ainda — tente de novo em instantes.",
      /**
       * O MOTIVO VAI JUNTO — MAS SÓ FORA DE PRODUÇÃO (Fixly 13, pág. 4).
       *
       * Esta mensagem ficou meses na tela do dono sem ninguém saber por quê —
       * e a causa era prosaica: `payment_status` não tinha o valor
       * `'pendente'`, então TODO Pix falhava aqui (ver migração 0038). O
       * Postgres dizia exatamente isso ("invalid input value for enum"), mas a
       * frase morria no `console.error` de um servidor que ninguém abre.
       *
       * ⚠️ EM PRODUÇÃO O TEXTO DO BANCO NÃO SAI DAQUI. Mensagem de erro do
       * Postgres carrega nome de coluna, de tipo e de constraint; devolvida ao
       * navegador, ela entrega a planta da tabela `payments` a qualquer
       * contratante que insista em pagar e vá anotando as respostas. O
       * diagnóstico continua inteiro no `console.error` acima, que é onde ele
       * deve morar — o erro do Fixly 13 foi ninguém LER o log, não o log ser
       * insuficiente.
       */
      detail:
        process.env.NODE_ENV === "production"
          ? "Se continuar, avise o suporte — o motivo ficou registrado no nosso log."
          : erroInsert.message,
    };
  }

  if (charge.status === "retido") {
    await supabase.from("service_requests").update({ status: "a_caminho" }).eq("id", requestId);
  }

  return {
    ok: true,
    status: charge.status,
    breakdown,
    pixQrCode: charge.pixQrCode,
    pixQrCodeBase64: charge.pixQrCodeBase64,
    pixExpiresAt: charge.pixExpiresAt,
    clientSecret: charge.clientSecret,
  };
}

/**
 * SELO FIX — segue o serviço sem passar pelo gateway.
 *
 * Exige selo NOS DOIS LADOS: se o prestador que aceitou for conta real, a
 * cobrança entra em vigor e esta ação recusa. É a regra que impede alguém de
 * fechar serviço de verdade sem pagar só porque o contratante tem selo.
 *
 * Não grava em `payments` de propósito — sem linha de pagamento, o valor não
 * entra na carteira do prestador, não vira saque e não aparece no faturamento.
 * O `no_charge` no pedido é o que sustenta a tarja na tela.
 */
export async function skipPayment(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select("id, client_id, provider_id, status, no_charge")
    .eq("id", requestId)
    .single();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };
  if (["concluido", "cancelado"].includes(req.status)) {
    return { ok: false, error: "Este serviço já foi finalizado." };
  }

  const admin = createAdminClient();

  // já pago de verdade? não deixa "virar" cortesia depois
  const pay = await pagamentoVigente(admin, requestId, "id, status");
  if (pay) {
    return { ok: false, error: "Este serviço já tem um pagamento em andamento." };
  }

  // o selo é lido no SERVIDOR — a tela nunca decide isso
  const ids = [req.client_id, req.provider_id].filter(Boolean) as string[];
  const { data: perfis } = (await admin
    .from("profiles")
    .select("id, fix_badge, full_name")
    .in("id", ids)) as { data: { id: string; fix_badge: boolean | null; full_name: string }[] | null };

  const cliente = perfis?.find((p) => p.id === req.client_id);
  if (!cliente?.fix_badge) return { ok: false, error: "Sua conta não tem Selo Fix." };

  if (req.provider_id) {
    const prestador = perfis?.find((p) => p.id === req.provider_id);
    if (!prestador?.fix_badge) {
      return {
        ok: false,
        error: `${prestador?.full_name ?? "O prestador"} é uma conta real — o pagamento é obrigatório neste serviço.`,
      };
    }
  }

  const { error } = await admin
    .from("service_requests")
    .update({ no_charge: true, status: "a_caminho" })
    .eq("id", requestId);
  if (error) return { ok: false, error: error.message };

  return { ok: true };
}

/**
 * Último recurso: o gateway recebeu dinheiro para este pedido e nós não temos
 * linha nenhuma. Reconstrói a linha a partir do que o gateway responde.
 *
 * ⚠️ O VALOR NÃO VEM DO GATEWAY. A conta é refeita aqui do jeito de sempre (a
 * proposta aceita manda) e só então comparada com o que o gateway diz ter
 * recebido. Aceitar o valor de fora seria deixar o dinheiro definir a comissão
 * — e um pagamento a menos passaria a valer como serviço pago.
 */
async function recuperarPagamentoPerdido(
  requestId: string,
  userId: string,
): Promise<{ status: "retido" | "pendente" | "recusado" | "desconhecido" }> {
  const admin = createAdminClient();

  const { data: req } = await admin
    .from("service_requests")
    .select("id, client_id, status, final_price, estimated_price, travel_fee, advance_pct")
    .eq("id", requestId)
    .maybeSingle();
  if (!req || req.client_id !== userId) return { status: "desconhecido" };
  if (["concluido", "cancelado"].includes(req.status)) return { status: "desconhecido" };

  const achado = await findChargeByReference(requestId);
  if (!achado || achado.status !== "retido") return { status: achado ? "pendente" : "desconhecido" };

  const frete = Number(req.travel_fee ?? 0) || 0;
  const valorServico = Math.max(Number(req.final_price ?? req.estimated_price ?? 0) - frete, 0);
  const metodo: PayMethod = achado.method === "pix" ? "pix" : "cartao";
  const breakdown = paymentBreakdown(valorServico, metodo, Number(req.advance_pct ?? 0), frete);

  // o gateway tem que ter recebido o que a nossa conta diz — senão é caso de suporte
  if (Math.abs(achado.amount - breakdown.amount) > 0.05) {
    console.error("[pagamento] recuperação abortada: valor divergente", {
      requestId, gatewayId: achado.id, recebido: achado.amount, esperado: breakdown.amount,
    });
    return { status: "pendente" };
  }

  console.warn("[pagamento] linha recriada a partir do external_reference", {
    requestId, gatewayId: achado.id,
  });

  const { error } = await admin.from("payments").insert({
    request_id: requestId,
    amount: breakdown.amount,
    fee: breakdown.platformFee,
    gateway_fee: breakdown.gatewayFee,
    provider_net: breakdown.providerNet,
    advance_pct: breakdown.advancePct,
    advance_amount: breakdown.advanceAmount,
    advance_fee: breakdown.advanceFee,
    method: metodo,
    gateway: "mercadopago",
    gateway_id: achado.id,
    gateway_status: "recuperado",
    status: "retido",
  });
  if (error) return { status: "pendente" };

  await admin.from("service_requests").update({ status: "a_caminho" }).eq("id", requestId);
  return { status: "retido" };
}

/**
 * Consulta o pagamento no gateway (a tela do PIX chama isto de tempo em tempo).
 * Se o gateway já confirmou, promove o pedido — evita que um webhook perdido
 * deixe o cliente travado com o QR na tela.
 */
export async function checkPaymentStatus(requestId: string): Promise<PaymentStatusResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: "desconhecido" };

  const admin = createAdminClient();
  // `limit(1)` e não `maybeSingle()`: com duas linhas de pagamento no mesmo
  // pedido o `maybeSingle` devolve erro e `pay` vem nulo — a função cairia na
  // recuperação por `external_reference` como se não houvesse pagamento nenhum.
  //
  // ⚠️ Tentativa ABANDONADA não conta (0041): depois que o cliente troca de
  // meio de pagamento, a linha velha fica em `cancelado`. Sem este filtro ela
  // continuaria sendo "a mais recente" e a tela seguiria perguntando ao
  // gateway por uma cobrança que nós mesmos matamos.
  const { data: pagamentos, error: erroConsulta } = await admin
    .from("payments")
    .select("id, gateway_id, status, request_id, created_at, service_requests!inner(client_id)")
    .eq("request_id", requestId)
    .not("status", "in", "(reembolsado,cancelado)")
    .order("created_at", { ascending: false })
    .limit(1);

  /**
   * ⚠️ CONSULTA QUE FALHA NÃO PODE VIRAR "NÃO EXISTE PAGAMENTO".
   *
   * `data` vem `null` tanto quando não há linha quanto quando a consulta deu
   * erro — e os dois casos levavam ao mesmo lugar: a recuperação por
   * `external_reference`, como se o pedido nunca tivesse tido cobrança. Foi
   * assim que o filtro acima, sozinho, derrubou a tela do Pix: enquanto o
   * valor `'cancelado'` não existir no enum, o Postgres recusa o `not in`
   * inteiro ("invalid input value for enum payment_status") e TODA consulta
   * de pagamento volta vazia, em silêncio.
   */
  if (erroConsulta) {
    console.error("[pagamento] consulta de cobrança falhou — a tela não sabe o estado real", {
      requestId,
      erro: erroConsulta.message,
      dica: "migração 0041 aplicada? o enum payment_status precisa ter 'cancelado'",
    });
    return { status: "desconhecido" };
  }
  const pay = pagamentos?.[0];

  /**
   * SEM LINHA EM `payments`, PERGUNTE AO GATEWAY MESMO ASSIM (Fixly 12).
   *
   * Este `return "desconhecido"` era o fim da linha, e é onde o dinheiro do
   * dono ficou preso: ele pagou um Pix, o valor entrou na conta do Mercado
   * Pago e o nosso banco não tinha linha nenhuma para consultar. Sem linha não
   * há `gateway_id`, e todo o resto do sistema procura por `gateway_id`.
   *
   * A saída é a referência, que é NOSSA: `external_reference` viaja na criação
   * da cobrança valendo o id do pedido, e existe no lado do MP mesmo quando a
   * nossa gravação falhou. Se houver dinheiro aprovado lá, a linha que faltava
   * é criada aqui e o pedido anda.
   */
  if (!pay) return await recuperarPagamentoPerdido(requestId, user.id);
  const requestOwner = Array.isArray(pay.service_requests)
    ? pay.service_requests[0]
    : pay.service_requests;
  if (!requestOwner || requestOwner.client_id !== user.id) return { status: "desconhecido" };
  if (pay.status === "retido") return { status: "retido" };

  const live = pay.gateway_id ? await fetchChargeStatus(pay.gateway_id as string) : null;
  if (!live) return { status: "pendente" };

  if (live.status === "retido") {
    await admin.from("payments").update({ status: "retido", gateway_status: "retido" }).eq("id", pay.id);
    await admin.from("service_requests").update({ status: "a_caminho" }).eq("id", requestId);
  } else if (live.status === "recusado") {
    /**
     * Recusada ou EXPIRADA (o MP responde `cancelled` quando o Pix vence, e
     * `mapStatus` traz os dois como "recusado"). A linha sai de cena junto:
     * sem isso a trava de cobrança dupla continuaria valendo para uma
     * cobrança que não existe mais, e a tela ficaria girando "aguardando o
     * pagamento" até o cliente desistir.
     */
    await admin
      .from("payments")
      .update({ status: "cancelado", gateway_status: live.detail || "recusado" })
      .eq("id", pay.id);
  }

  /**
   * O copia-e-cola volta junto. É ele que reconstrói a tela do Pix para quem
   * saiu e voltou — antes o código só existia no retorno da criação da
   * cobrança, e sair da aba o apagava para sempre.
   */
  return {
    status: live.status,
    pixQrCode: live.pixQrCode,
    pixQrCodeBase64: live.pixQrCodeBase64,
    pixExpiresAt: live.pixExpiresAt,
  };
}

/**
 * O cliente desistiu do meio escolhido e quer pagar de outro jeito.
 *
 * É o mesmo cuidado do `processPayment`: confere no gateway se a cobrança não
 * foi paga agora e só então a encerra dos dois lados. Existe como ação própria
 * porque o caminho natural é a TELA oferecer "trocar forma de pagamento" — sem
 * ela o cliente tinha de adivinhar que bastava mandar pagar de novo.
 */
export async function cancelPendingPayment(
  requestId: string,
): Promise<{ ok: boolean; error?: string; paid?: boolean }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select("id, client_id")
    .eq("id", requestId)
    .single();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };

  const admin = createAdminClient();
  const { data: linhas } = await admin
    .from("payments")
    .select("id, status, gateway_id")
    .eq("request_id", requestId)
    .not("status", "in", "(reembolsado,cancelado)")
    .order("created_at", { ascending: false })
    .limit(1);
  const pay = linhas?.[0];
  if (!pay) return { ok: true };
  if (pay.status === "retido" || pay.status === "liberado") return { ok: true, paid: true };

  const live = pay.gateway_id ? await fetchChargeStatus(pay.gateway_id as string) : null;
  if (live?.status === "retido") {
    await admin.from("payments").update({ status: "retido", gateway_status: "retido" }).eq("id", pay.id);
    await admin
      .from("service_requests")
      .update({ status: "a_caminho" })
      .eq("id", requestId)
      .eq("status", "aceito");
    return { ok: true, paid: true };
  }

  const cancelada = pay.gateway_id ? await cancelCharge(pay.gateway_id as string) : true;
  if (!cancelada) {
    return { ok: false, error: "Não conseguimos encerrar a cobrança. Tente de novo em instantes." };
  }
  const { error } = await admin
    .from("payments")
    .update({ status: "cancelado", gateway_status: "cancelado_pelo_cliente" })
    .eq("id", pay.id);
  if (error) return { ok: false, error: "Não foi possível encerrar a cobrança. Avise o suporte." };
  return { ok: true };
}

/**
 * 🧪 SÓ EM AMBIENTE DE TESTE: confirma o pagamento sem o banco.
 *
 * Por que precisa existir: com credencial `TEST-` o Mercado Pago gera um QR
 * que NENHUM app de banco paga — o Pix de teste só é pago por uma conta de
 * teste do MP. Sem isto, o fluxo do Fixly não pode ser percorrido até o fim em
 * casa: trava no "aguardando o pagamento" e ninguém vê o dinheiro entrar na
 * carteira do prestador, que é justamente o que se quer conferir.
 *
 * Faz EXATAMENTE o que o webhook faz quando o dinheiro cai — marca a cobrança
 * como retida e promove o pedido — para que o que se testa aqui seja o mesmo
 * caminho que roda em produção, e não um atalho paralelo.
 *
 * ⚠️ TRÊS TRAVAS, e as três são no servidor:
 *   1. só com gateway em sandbox (`TEST-` ou sem credencial). Em produção
 *      (`APP_USR-`) esta ação recusa — senão seria um botão de "dar serviço
 *      por pago" sem dinheiro nenhum ter entrado;
 *   2. só em pedido de conta de TESTE (`profiles.is_test`);
 *   3. só o dono do pedido.
 */
export async function simulateSandboxPayment(
  requestId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isGatewaySandbox()) {
    return { ok: false, error: "Indisponível: o gateway está em produção." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const admin = createAdminClient();
  const { data: req } = await admin
    .from("service_requests")
    .select("id, client_id, status, client:profiles!service_requests_client_id_fkey(is_test)")
    .eq("id", requestId)
    .single();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };

  const clienteTeste = Array.isArray(req.client)
    ? (req.client[0] as { is_test?: boolean } | undefined)?.is_test
    : (req.client as { is_test?: boolean } | null)?.is_test;
  if (!clienteTeste) {
    return { ok: false, error: "Disponível apenas em contas de teste." };
  }

  const { data: linhas } = await admin
    .from("payments")
    .select("id, status")
    .eq("request_id", requestId)
    .not("status", "in", "(reembolsado,cancelado)")
    .order("created_at", { ascending: false })
    .limit(1);
  const pay = linhas?.[0];
  if (!pay) return { ok: false, error: "Gere a cobrança antes de confirmar." };
  if (pay.status !== "pendente") return { ok: true };

  await admin
    .from("payments")
    .update({ status: "retido", gateway_status: "approved:simulado_sandbox", paid_at: new Date().toISOString() })
    .eq("id", pay.id);

  const { data: promovido } = await admin
    .from("service_requests")
    .update({ status: "a_caminho" })
    .eq("id", requestId)
    .eq("status", "aceito")
    .select("id");
  if (!promovido || promovido.length === 0) {
    console.warn("[pagamento/sandbox] confirmado, mas o pedido não estava em 'aceito'", { requestId });
  }
  return { ok: true };
}

/**
 * Contratante APROVA a liberação do adiantamento (parte que o prestador recebe
 * antes de concluir). Só o dono do pedido; exige que já esteja pago (retido).
 * (Simulado, como o resto do pagamento.)
 */
export async function approveAdvance(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select("id, client_id, advance_pct, status")
    .eq("id", requestId)
    .single();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };
  if (!req.advance_pct || req.advance_pct <= 0) return { ok: false, error: "Este serviço não tem adiantamento." };
  if (!["a_caminho", "em_andamento"].includes(req.status)) return { ok: false, error: "Pague o serviço antes de liberar o adiantamento." };

  await supabase.from("service_requests").update({ advance_approved: true }).eq("id", requestId);

  // marca no pagamento para o adiantamento APARECER na carteira do prestador
  // (era a reclamação "liberei um adiantamento, mas não apareceu nos ganhos")
  const admin = createAdminClient();
  const pay = await pagamentoVigente(admin, requestId, "id, gateway_id, advance_amount, advance_released_at");
  if (pay && !pay.advance_released_at) {
    try {
      if (pay.gateway_id) await releaseAdvance(pay.gateway_id, Number(pay.advance_amount ?? 0));
    } catch { /* no mock não há o que liberar */ }
    await admin
      .from("payments")
      .update({ advance_released_at: new Date().toISOString() })
      .eq("id", pay.id);
  }
  return { ok: true };
}

/** Contratante aprova a conclusão: libera o escrow ao prestador. */
export async function approveService(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select("id, client_id, provider_done_at")
    .eq("id", requestId)
    .single();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };
  // Fixly 14: aprovar é conferir o que o profissional disse que terminou —
  // antes de ele marcar "concluído" não há o que aprovar
  if (!req.provider_done_at) {
    return { ok: false, error: "O profissional ainda não marcou o serviço como concluído." };
  }

  const admin = createAdminClient();
  const pay = await pagamentoVigente(admin, requestId, "id, gateway_id, method, status, refund_started_at");
  if (pay?.refund_started_at) return { ok: false, error: "O pagamento deste serviço está sendo decidido pela equipe Fixly." };

  try {
    if (pay?.gateway_id) await releaseEscrow(pay.gateway_id);
  } catch { /* ignora falha de liberacao no mock */ }

  /**
   * `available_at` = quando o valor liberado fica sacável (prazo do gateway).
   * É o que alimenta o "seu pagamento cai dia X" na carteira do prestador.
   *
   * ⚠️ Atualiza POR `id`, não por `request_id`: um pedido pode carregar
   * tentativas abandonadas (0041), e o filtro por pedido marcaria todas elas
   * como `liberado` — inclusive uma cobrança que nunca foi paga. O prestador
   * veria em "disponível" um dinheiro que não existe, e o saque sairia dele.
   */
  if (pay?.id) {
    const now = new Date();
    await admin
      .from("payments")
      .update({
        status: "liberado",
        released_at: now.toISOString(),
        available_at: settlementDate((pay?.method as PayMethod) ?? "pix", now).toISOString(),
      })
      .eq("id", pay.id);
  }
  await supabase.from("service_requests").update({ status: "concluido" }).eq("id", requestId);

  /**
   * Concluir recalcula a nota do profissional (trigger `on_request_completed`),
   * e é aí que o Selo Fixly pode entrar ou cair. Este é o único momento natural
   * para avisar — o Postgres do Supabase não manda e-mail sozinho.
   * Nunca derruba a aprovação: o serviço já foi concluído e o dinheiro liberado.
   */
  try {
    await notifySealChanges();
  } catch (e: any) {
    console.error("[selo] falha ao avisar mudança de selo:", e?.message ?? e);
  }

  return { ok: true };
}

/** Colunas que a política de cancelamento precisa para fechar a conta. */
const CANCEL_FIELDS =
  "id, client_id, provider_id, status, mode, urgent, final_price, estimated_price, travel_fee, created_at, accepted_at, departed_at, started_at";

/**
 * PRÉVIA do cancelamento — a conta ANTES de o cliente confirmar.
 *
 * Existe separada de propósito: a caixa de "Cancelar serviço?" precisa dizer
 * quanto fica retido e quanto volta, com a cláusula que sustenta o número. Um
 * cancelamento que cobra 50% sem avisar antes é reclamação certa (e com razão).
 * Usa a MESMA função pura do cancelamento de verdade, então não há como as duas
 * contas divergirem.
 */
export async function previewCancel(
  requestId: string,
  motivo: MotivoCancelamento = "desisti",
): Promise<{ ok: boolean; error?: string; conta?: ContaCancelamento; prazo?: string; pago?: boolean }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select(CANCEL_FIELDS)
    .eq("id", requestId)
    .maybeSingle();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };

  const admin = createAdminClient();
  const pay = await pagamentoVigente(admin, requestId, "status, method");

  const pago = pay?.status === "retido";
  return {
    ok: true,
    pago,
    conta: contaDoCancelamento(req as any, motivo),
    prazo: prazoDoReembolso(pay?.method as string | null),
  };
}

/**
 * Cancela o pedido/serviço APLICANDO A POLÍTICA (itens 3, 5, 7 e 8).
 *
 * O que mudou em relação à versão anterior, que devolvia sempre 100%:
 *
 *  - a conta vem de `contaDoCancelamento` — retenção de 30% depois do aceite,
 *    50% (ou o frete, o que for maior) depois do deslocamento, frete no no-show
 *    do cliente, nada nos demais casos;
 *  - o estorno no gateway é **parcial** quando a política manda reter. Isso já
 *    era suportado (`refundCharge(id, amount)`), só não era usado;
 *  - **execução já iniciada não vira número automático**: o item 3.4 fala em
 *    "etapa efetivamente executada, apurada mediante evidências". O serviço é
 *    interrompido, o dinheiro fica RETIDO (item 8) e o suporte decide. Inventar
 *    uma porcentagem aqui seria pagar de menos a um e cobrar de mais do outro.
 *
 * A ORDEM importa e não é estética: o gateway é chamado ANTES de marcar o banco.
 * Se o estorno falhar, nada é gravado e o dinheiro não some do mapa.
 */
export async function cancelService(
  requestId: string,
  opts?: { motivo?: MotivoCancelamento; reason?: string },
): Promise<{
  ok: boolean;
  error?: string;
  refunded?: boolean;
  conta?: ContaCancelamento;
  prazo?: string;
}> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select(CANCEL_FIELDS)
    .eq("id", requestId)
    .single();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };
  if (["concluido", "cancelado"].includes(req.status)) return { ok: false, error: "Este serviço não pode ser cancelado." };

  const motivo: MotivoCancelamento = opts?.motivo ?? "desisti";
  const conta = contaDoCancelamento(req as any, motivo);

  const admin = createAdminClient();
  // ⚠️ era `.maybeSingle()`: com uma tentativa abandonada (0041) vinha `null`, e o
  // serviço era cancelado SEM devolver o dinheiro
  const pay = await pagamentoVigente(
    admin,
    requestId,
    "id, status, gateway_id, amount, method, provider_net, refund_started_at",
  );
  if (pay?.refund_started_at) return { ok: false, error: "O pagamento deste serviço está sendo decidido pela equipe Fixly." };

  let refunded = false;
  const temDinheiroPreso = !!pay && pay.status === "retido";

  if (temDinheiroPreso && !conta.apuracao && conta.reembolso > 0) {
    /**
     * Quanto pedir de volta ao gateway: o reembolso da política, limitado ao
     * que foi realmente cobrado. `amount` é o TOTAL cobrado (serviço + frete +
     * eventual acréscimo do cartão), e a conta da política roda sobre o valor
     * combinado — sem o teto, um arredondamento pediria estorno maior que a
     * cobrança e o gateway recusaria a operação inteira.
     */
    const cobrado = Number(pay!.amount ?? 0) || 0;
    const devolver = Math.min(conta.reembolso, cobrado);
    const integral = devolver >= cobrado - 0.01;

    if (pay!.gateway_id) {
      try {
        await refundCharge(pay!.gateway_id as string, integral ? undefined : devolver);
      } catch (e: any) {
        return { ok: false, error: "Não foi possível estornar o pagamento: " + e.message };
      }
    }

    if (integral) {
      await admin
        .from("payments")
        .update({
          status: "reembolsado",
          refunded_amount: devolver,
          retained_amount: 0,
          cancel_stage: conta.stage,
        })
        .eq("id", pay!.id);
    } else {
      /**
       * Parte ficou retida: ela é do PROFISSIONAL (o item 3.2 chama de
       * compensação pela reserva de agenda). Marcar `liberado` é o que faz esse
       * dinheiro aparecer no saldo dele; deixar `retido` esconderia uma
       * compensação que já está decidida.
       *
       * ⚠️ A comissão incide sobre a parte de SERVIÇO e **não sobre o frete** —
       * a mesma regra do pagamento normal. Passar `conta.retido` inteiro aqui
       * cobraria 15% do deslocamento justo no cancelamento, que é quando o
       * profissional já gastou a gasolina e não vai executar o serviço.
       */
      const liquidoDaRetencao = providerNet(conta.retidoServico, conta.retidoFrete);
      await admin
        .from("payments")
        .update({
          status: "liberado",
          provider_net: liquidoDaRetencao,
          released_at: new Date().toISOString(),
          available_at: settlementDate((pay!.method as PayMethod) ?? "pix").toISOString(),
          refunded_amount: devolver,
          retained_amount: conta.retido,
          cancel_stage: conta.stage,
        })
        .eq("id", pay!.id);
    }
    refunded = true;
  } else if (temDinheiroPreso && conta.apuracao) {
    // item 8: o valor NÃO se move enquanto a apuração corre
    await admin
      .from("payments")
      .update({ cancel_stage: conta.stage })
      .eq("id", pay!.id);
  }

  await supabase
    .from("service_requests")
    .update({
      status: "cancelado",
      cancel_reason: opts?.reason ?? null,
      cancel_stage: conta.stage,
      cancelled_by: user.id,
    })
    .eq("id", requestId);

  // aviso explícito para a outra ponta (app + e-mail) — nunca derruba o cancelamento
  try {
    const { data: eu } = await admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    await avisarCancelamentoPeloCliente(admin, {
      id: requestId,
      provider_id: req.provider_id ?? null,
      clienteNome: (eu?.full_name as string | undefined) ?? "",
    });
  } catch (e) {
    console.error("[cancelService] aviso:", e);
  }

  return { ok: true, refunded, conta, prazo: prazoDoReembolso(pay?.method as string | null) };
}

/**
 * CARTEIRA (Apple Pay / Google Pay) — confirmação.
 *
 * O navegador confirma a cobrança com a digital do dono do aparelho e avisa
 * aqui. **Nada do que ele diz é aceito**: o servidor consulta a intenção no
 * Stripe e só grava o pagamento se o próprio Stripe disser `succeeded` e o
 * valor bater com o do pedido. Sem isso, bastaria uma chamada forjada para
 * "pagar" um serviço de graça.
 */
export async function confirmWalletPayment(
  requestId: string,
  paymentIntentId: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const { data: req } = await supabase
    .from("service_requests")
    .select("id, client_id, status, final_price, estimated_price, travel_fee, advance_pct, provider_id")
    .eq("id", requestId)
    .maybeSingle();
  if (!req || req.client_id !== user.id) return { ok: false, error: "Pedido inválido" };
  await registrarAceite("contratacao", requestId).catch((e) => console.error("[aceite] contratação:", e));

  const { getStripePaymentIntent } = await import("@/lib/stripe");
  let pi;
  try {
    pi = await getStripePaymentIntent(paymentIntentId);
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "Não foi possível confirmar o pagamento." };
  }

  if (pi.mapped !== "retido") return { ok: false, error: "O pagamento ainda não foi confirmado." };
  // Toda PaymentIntent do Fixly nasce com `metadata.request_id`; sem ele, não é nossa.
  if (pi.requestId !== requestId) {
    return { ok: false, error: "Este pagamento é de outro pedido." };
  }

  // `final_price` JÁ inclui o frete (accept_proposal soma os dois); a comissão
  // incide só sobre o serviço, então os dois precisam entrar separados.
  const freteCarteira = Number(req.travel_fee ?? 0) || 0;
  const valorServico = Math.max(Number(req.final_price ?? req.estimated_price ?? 0) - freteCarteira, 0);
  const metodo: PayMethod = "google_pay"; // a tarifa é a mesma nas duas carteiras
  const breakdown = paymentBreakdown(valorServico, metodo, Number(req.advance_pct ?? 0), freteCarteira);

  // o que o Stripe diz ter recebido é a verdade
  if (Math.abs(pi.amount - breakdown.amount) > 0.05) {
    return { ok: false, error: "O valor pago não confere com o do serviço. Fale com o suporte." };
  }

  const admin = createAdminClient();

  /**
   * ⚠️ A LINHA JÁ EXISTE — e nasce `pendente`.
   *
   * `processPayment` grava a cobrança (com o id da PaymentIntent) ANTES de o
   * navegador confirmar. A versão anterior via essa linha, achava que era
   * "já gravado" e devolvia ok sem promovê-la: o Stripe recebia, a tela dizia
   * pago e o pedido ficava `aceito` com o pagamento `pendente` para sempre
   * (achado no teste de 10/12/2026). Idempotente continua: retido não regrava.
   */
  const { data: existente } = await admin
    .from("payments")
    .select("id, status, request_id")
    .eq("gateway_id", paymentIntentId)
    .maybeSingle();

  if (existente && existente.request_id !== requestId) {
    return { ok: false, error: "Este pagamento é de outro pedido." };
  }
  // já gravado como pago: nada a fazer (idempotente)
  if (existente && (existente.status === "retido" || existente.status === "liberado")) return { ok: true };

  /**
   * 🔴 ESTORNO NÃO VOLTA A SER PAGO (revisão de segurança, 10/12/2026).
   *
   * Uma PaymentIntent estornada CONTINUA `succeeded` no Stripe, com o mesmo
   * `amount_received` — status e valor passam. A versão anterior promovia
   * qualquer linha que não fosse retido/liberado, inclusive `reembolsado`:
   * o cliente cancelava com estorno, chamava esta ação com o id antigo, a
   * linha voltava a `retido` e o profissional podia sacar um dinheiro que já
   * tinha sido devolvido. Só sai de `pendente`, e só com o pedido ainda
   * esperando pagamento.
   */
  if (existente && existente.status !== "pendente") {
    return { ok: false, error: "Este pagamento não está mais ativo." };
  }
  if (req.status !== "aceito") {
    return { ok: false, error: "Este serviço não está aguardando pagamento." };
  }

  if (existente) {
    // `.eq("status","pendente")` + conferir a linha devolvida: um update que
    // casa zero linhas não dá erro nenhum, e o pedido andaria sem pagamento.
    const { data: promovida, error } = await admin
      .from("payments")
      .update({ status: "retido", gateway_status: "retido" })
      .eq("id", existente.id)
      .eq("status", "pendente")
      .select("id");
    if (error || !promovida?.length) {
      console.error("[carteira] pago no Stripe e NÃO marcado", { requestId, paymentIntentId, erro: error?.message });
      return { ok: false, error: "Pagamento feito, mas não conseguimos registrar. Fale com o suporte." };
    }
  } else {
    const { error } = await admin.from("payments").insert({
      request_id: requestId,
      amount: breakdown.amount,
      fee: breakdown.platformFee,
      gateway_fee: breakdown.gatewayFee,
      provider_net: breakdown.providerNet,
      advance_pct: breakdown.advancePct,
      advance_amount: breakdown.advanceAmount,
      advance_fee: breakdown.advanceFee,
      method: metodo,
      gateway: "stripe",
      gateway_id: paymentIntentId,
      gateway_status: "retido",
      split_mode: "escrow",
      status: "retido",
    });
    if (error) {
      console.error("[carteira] pago no Stripe e NÃO gravado", { requestId, paymentIntentId, erro: error.message });
      return { ok: false, error: "Pagamento feito, mas não conseguimos registrar. Fale com o suporte." };
    }
  }

  await admin
    .from("service_requests")
    .update({ status: "a_caminho" })
    .eq("id", requestId)
    .eq("status", "aceito");
  revalidatePath(`/app/contratante/servico/${requestId}`);
  return { ok: true };
}
