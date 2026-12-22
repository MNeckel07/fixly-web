import "server-only";
import { paymentBreakdown, type PayMethod, type PaymentBreakdown } from "./pricing";
import type { SavedCard } from "./types";

export type { SavedCard };

/**
 * Camada de gateway de pagamento (server-only).
 *
 * Com MP_ACCESS_TOKEN configurado, fala com o Mercado Pago de verdade; sem ela,
 * opera em modo simulado (mock) para desenvolvimento local — as telas e o banco
 * funcionam igual, só não há dinheiro real.
 *
 * MODELO DE REPASSE
 *   1. o contratante paga o valor total;
 *   2. descontos, na ordem em que o MP aplica:
 *        tarifa do gateway  →  comissão Fixly (15%)  →  taxa de adiantamento;
 *   3. o líquido do prestador fica RETIDO até o contratante aprovar;
 *   4. aprovado, entra no saldo dele e fica sacável após o prazo do meio de
 *      pagamento (`available_at`);
 *   5. o saque vai para a chave PIX do cadastro (fila em `withdrawals`).
 *
 * Quando o prestador conecta a conta Mercado Pago dele (OAuth), o passo 3/4
 * é feito pelo próprio MP via `application_fee` (modo "split").
 */

export interface ChargeResult {
  id: string;
  gateway: "mercadopago" | "stripe" | "mock";
  status: "retido" | "pendente" | "recusado";
  method: PayMethod;
  breakdown: PaymentBreakdown;
  splitMode: "escrow" | "split";
  /** PIX: copia-e-cola e imagem do QR. */
  pixQrCode?: string;
  pixQrCodeBase64?: string;
  pixExpiresAt?: string;
  /** Carteiras (Stripe): segredo para o navegador confirmar com a digital. */
  clientSecret?: string;
  gatewayStatusDetail?: string;
}

export function isMercadoPagoConfigured() {
  return !!process.env.MP_ACCESS_TOKEN;
}

/** As carteiras estão disponíveis? (depende do Stripe estar configurado) */
export function walletPaymentsEnabled(): boolean {
  return !!process.env.STRIPE_SECRET_KEY && !!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
}

/**
 * Estamos em ambiente de TESTE (ou sem gateway)?
 *
 * Importa para o PIX: com credencial `TEST-` o Mercado Pago gera um BR Code
 * válido na forma, mas ligado a uma conta de teste — o app do banco lê e
 * responde "QR inválido". Não é defeito nosso, e sem avisar na tela isso vira
 * chamado de suporte toda vez. Só uma conta de teste do MP paga esse QR.
 */
export function isGatewaySandbox() {
  const token = process.env.MP_ACCESS_TOKEN;
  return !token || token.startsWith("TEST-");
}

export interface ChargeInput {
  /** Preço do SERVIÇO (sem o frete). É a base da comissão. */
  amount: number;
  /** Frete: entra no total cobrado e sai inteiro ao prestador, sem comissão. */
  travelFee?: number;
  method: PayMethod;
  description: string;
  payerEmail?: string;
  payerDocument?: string;
  advancePct?: number;
  /** id do pedido — volta no webhook para conciliar. */
  externalReference?: string;
  /** Cartão/carteiras: token do Checkout Bricks. */
  cardToken?: string;
  installments?: number;
  paymentMethodId?: string;
  issuerId?: string;
  /** Cartão salvo: o dono do cartão no gateway (payer vira o customer). */
  customerId?: string;
  /** Presente = prestador conectou a conta dele; o MP faz o split. */
  providerAccessToken?: string;
}

/**
 * Cria a cobrança. PIX volta `pendente` (confirma no webhook); cartão
 * aprovado volta `retido` na hora.
 */
export async function createEscrowCharge(input: ChargeInput): Promise<ChargeResult> {
  const breakdown = paymentBreakdown(input.amount, input.method, input.advancePct ?? 0, input.travelFee ?? 0);

  /**
   * CARTEIRAS vão para o Stripe: o Mercado Pago não oferece Apple Pay nem
   * Google Pay no Brasil. Pix e cartão digitado continuam no MP, que cobra
   * menos no Pix. Um gateway por meio de pagamento, cada um no que é melhor.
   */
  const stripe = await import("./stripe");
  if (stripe.isWalletMethod(input.method)) {
    if (!stripe.isStripeConfigured()) {
      throw new Error("Pagamento por carteira digital ainda não está disponível. Use Pix ou cartão.");
    }
    return stripe.createStripeWalletIntent({
      // o que vai ao gateway é o TOTAL (serviço + frete + acréscimo)
      amount: breakdown.amount,
      method: input.method,
      description: input.description,
      requestId: input.externalReference ?? "",
      payerEmail: input.payerEmail,
      breakdown,
    });
  }

  if (isMercadoPagoConfigured()) {
    const mp = await import("./mercadopago");
    return mp.createMercadoPagoCharge(input, breakdown);
  }

  // Modo simulado (local): PIX finge um QR, cartão aprova na hora.
  await new Promise((r) => setTimeout(r, 900));
  const id = `mock_${Math.random().toString(36).slice(2, 10)}`;
  return {
    id,
    gateway: "mock",
    status: "retido",
    method: input.method,
    breakdown,
    splitMode: "escrow",
    ...(input.method === "pix"
      ? { pixQrCode: `00020126_MOCK_FIXLY_${id}_${breakdown.amount.toFixed(2)}` }
      : {}),
  };
}

/**
 * Estado atual da cobrança no gateway (tela do PIX faz polling nisto).
 *
 * Vem junto o copia-e-cola do Pix, quando a cobrança ainda o tiver: é assim
 * que a tela se REIDRATA depois que o cliente sai e volta. Guardar o BR Code
 * no nosso banco seria copiar um dado que já tem dono e prazo de validade.
 */
export async function fetchChargeStatus(
  chargeId: string,
): Promise<{
  status: ChargeResult["status"];
  detail?: string;
  pixQrCode?: string;
  pixQrCodeBase64?: string;
  pixExpiresAt?: string;
} | null> {
  if (chargeId.startsWith("pi_")) {
    const stripe = await import("./stripe");
    try {
      const pi = await stripe.getStripePaymentIntent(chargeId);
      return { status: pi.mapped, detail: pi.status };
    } catch {
      return null;
    }
  }
  if (!isMercadoPagoConfigured()) return { status: "retido" };
  const mp = await import("./mercadopago");
  try {
    const p = await mp.getMercadoPagoPayment(chargeId);
    return {
      status: p.mapped,
      detail: p.statusDetail,
      pixQrCode: p.pixQrCode,
      pixQrCodeBase64: p.pixQrCodeBase64,
      pixExpiresAt: p.pixExpiresAt,
    };
  } catch (e: any) {
    /**
     * ⚠️ ESTE `catch` ERA MUDO, e é caro: quem chama entende `null` como
     * "não consegui saber" e mostra ao cliente uma tela sem QR — idêntica à de
     * um pedido que nunca teve cobrança. Gateway fora do ar, token trocado e
     * id inexistente viram todos o mesmo silêncio. O log é o que separa os
     * três sem obrigar ninguém a adivinhar.
     */
    console.error("[gateway] não foi possível consultar a cobrança", {
      chargeId,
      erro: e?.message ?? String(e),
    });
    return null;
  }
}

/**
 * Cancela no gateway uma cobrança que ainda não foi paga.
 *
 * Devolve `false` quando não deu (já pago, já cancelado, gateway fora do ar) —
 * nunca lança. Quem chama decide o que fazer, e a decisão é sempre a mesma:
 * na dúvida, NÃO abandonar a cobrança do nosso lado, porque abandonar uma
 * cobrança que na verdade foi paga é perder dinheiro do cliente de vista.
 */
export async function cancelCharge(chargeId: string): Promise<boolean> {
  if (chargeId.startsWith("pi_")) {
    const stripe = await import("./stripe");
    try {
      await stripe.refundStripe(chargeId);
      return true;
    } catch {
      return false;
    }
  }
  // mock (sem credencial): não existe nada lá fora para cancelar
  if (!isMercadoPagoConfigured()) return true;
  const mp = await import("./mercadopago");
  try {
    await mp.cancelMercadoPagoPayment(chargeId);
    return true;
  } catch (e: any) {
    const msg = e?.message ?? String(e);
    /**
     * 404 = a cobrança NÃO EXISTE para esta credencial, e cobrança que não
     * existe não pode ser paga por ninguém: deixar o cliente seguir é seguro.
     *
     * Sem esta exceção, um `false` aqui trancava o pedido para sempre — e o
     * caso não é hipotético: ao trocar as credenciais de TESTE pelas de
     * PRODUÇÃO, toda cobrança criada no sandbox vira 404, porque ela vive no
     * outro ambiente. O cliente ficaria com uma linha pendente impossível de
     * encerrar e sem poder abrir outra.
     */
    if (/\(404\)/.test(msg)) {
      console.warn("[gateway] cobrança inexistente para esta credencial — tratando como encerrada", {
        chargeId,
      });
      return true;
    }
    console.warn("[gateway] não foi possível cancelar a cobrança", { chargeId, erro: msg });
    return false;
  }
}

/**
 * Procura no gateway um pagamento feito para ESTE pedido, sem depender de nada
 * gravado do nosso lado. É a rede de segurança de último recurso: serve
 * justamente para o caso em que a linha em `payments` não existe.
 *
 * Só o Mercado Pago responde a isto — é ele quem recebe o dinheiro de verdade.
 * No mock e sem credencial, devolve `null`: nada a recuperar.
 */
export async function findChargeByReference(
  requestId: string,
): Promise<{ id: string; status: ChargeResult["status"]; amount: number; method: string | null } | null> {
  if (!isMercadoPagoConfigured()) return null;
  const mp = await import("./mercadopago");
  try {
    const p = await mp.findMercadoPagoPaymentByReference(requestId);
    if (!p) return null;
    return { id: p.id, status: p.mapped, amount: p.amount, method: p.method };
  } catch {
    return null;
  }
}

/** Libera o valor retido ao prestador após a aprovação do contratante. */
export async function releaseEscrow(chargeId: string): Promise<void> {
  if (isMercadoPagoConfigured()) {
    const mp = await import("./mercadopago");
    await mp.releaseMercadoPago(chargeId);
    return;
  }
  await new Promise((r) => setTimeout(r, 200));
}

/** Libera só a parte adiantada (o contratante aprovou o adiantamento). */
export async function releaseAdvance(chargeId: string, amount: number): Promise<void> {
  if (isMercadoPagoConfigured()) {
    const mp = await import("./mercadopago");
    await mp.releaseMercadoPagoAdvance(chargeId, amount);
    return;
  }
  await new Promise((r) => setTimeout(r, 200));
}

/* ───────────────────── cartões salvos ───────────────────── */

/**
 * Sem gateway configurado (desenvolvimento), a carteira de cartões fica vazia e
 * salvar não faz nada — a tela continua funcionando, só não há o que listar.
 * É melhor do que inventar um cartão falso que não paga.
 */
export async function gatewayListCards(customerId: string): Promise<SavedCard[]> {
  if (!isMercadoPagoConfigured()) return [];
  const mp = await import("./mercadopago");
  return mp.listCustomerCards(customerId);
}

export async function gatewaySaveCard(customerId: string, token: string): Promise<SavedCard | null> {
  if (!isMercadoPagoConfigured()) return null;
  const mp = await import("./mercadopago");
  return mp.saveCustomerCard(customerId, token);
}

export async function gatewayDeleteCard(customerId: string, cardId: string): Promise<void> {
  if (!isMercadoPagoConfigured()) return;
  const mp = await import("./mercadopago");
  await mp.deleteCustomerCard(customerId, cardId);
}

/** Acha ou cria o "customer" do gateway para este e-mail. */
export async function gatewayEnsureCustomer(input: {
  email: string;
  firstName?: string;
  lastName?: string;
  document?: string;
}): Promise<string | null> {
  if (!isMercadoPagoConfigured()) return null;
  const mp = await import("./mercadopago");
  const found = await mp.findCustomerByEmail(input.email);
  if (found) return found;
  return mp.createCustomer(input);
}

/** Reembolsa (cancelamento do serviço). */
export async function refundCharge(chargeId: string, amount?: number): Promise<void> {
  // id do Stripe começa com `pi_` — é o que diz para qual gateway devolver
  if (chargeId.startsWith("pi_")) {
    const stripe = await import("./stripe");
    await stripe.refundStripe(chargeId, amount);
    return;
  }
  if (isMercadoPagoConfigured()) {
    const mp = await import("./mercadopago");
    await mp.refundMercadoPago(chargeId, amount);
    return;
  }
  await new Promise((r) => setTimeout(r, 200));
}

/**
 * Quanto o gateway já devolveu desta cobrança. LANÇA se não conseguir
 * perguntar: estornar sem saber é como se devolve duas vezes.
 */
export async function refundedSoFar(chargeId: string): Promise<number> {
  if (chargeId.startsWith("pi_")) {
    const stripe = await import("./stripe");
    return stripe.refundedStripe(chargeId);
  }
  if (isMercadoPagoConfigured()) {
    const mp = await import("./mercadopago");
    return (await mp.getMercadoPagoPayment(chargeId)).refunded;
  }
  // ⚠️ `refundCharge` sem credencial FINGE que estornou (é o mock). Aqui a
  // cobrança é real: sem a chave neste servidor, melhor recusar.
  throw new Error("Mercado Pago não configurado neste servidor");
}
