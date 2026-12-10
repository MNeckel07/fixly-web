"use client";

import { useEffect, useRef, useState } from "react";
import type { PayMethod } from "@/lib/pricing";
import { Loader2 } from "lucide-react";
import { confirmWalletPayment } from "@/app/(app)/app/contratante/pay.actions";

/**
 * Apple Pay / Google Pay pelo Stripe.
 *
 * O botão é renderizado pelo PRÓPRIO Stripe (exigência das duas carteiras: o
 * visual é padronizado pela Apple e pelo Google, e o cartão nunca chega ao
 * nosso formulário). Quem confirma é o aparelho, com digital ou Face ID.
 *
 * Se o aparelho não tiver carteira configurada, `canMakePayment()` devolve
 * nulo e a gente simplesmente não mostra nada — botão de carteira que não
 * funciona é pior do que não ter.
 */

/**
 * Só o pedaço do Stripe.js que a gente usa — o **Express Checkout Element**.
 *
 * ⚠️ Trocado em 10/12/2026: antes era o `paymentRequestButton`, que o Stripe
 * DESCONTINUOU e que nunca mostra Apple Pay fora do Safari. No Express
 * Checkout, com `applePay: "always"`, o Chrome/Edge/Firefox do computador
 * mostram o botão da Apple e abrem o QR code para pagar pelo iPhone.
 */
type StripeElements = {
  create(tipo: "expressCheckout", opts: Record<string, unknown>): StripeElement;
  submit(): Promise<{ error?: { message?: string } }>;
};
type StripeJs = {
  elements(opts: Record<string, unknown>): StripeElements;
  confirmPayment(opts: Record<string, unknown>): Promise<{
    error?: { message?: string };
    paymentIntent?: { id: string; status: string };
  }>;
};
type StripeElement = {
  mount(alvo: HTMLElement): void;
  destroy(): void;
  on(evento: string, cb: (ev: any) => void): void;
};

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeJs;
  }
}

const SDK = "https://js.stripe.com/v3/";

function carregarSdk(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Stripe) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existente = document.querySelector<HTMLScriptElement>(`script[src="${SDK}"]`);
    if (existente) {
      existente.addEventListener("load", () => resolve(!!window.Stripe));
      existente.addEventListener("error", () => resolve(false));
      return;
    }
    const s = document.createElement("script");
    s.src = SDK;
    s.async = true;
    s.onload = () => resolve(!!window.Stripe);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

/** Qual carteira o botão mostra — a outra (e o Link/cartão do navegador) fica de fora. */
export type Carteira = Extract<PayMethod, "apple_pay" | "google_pay">;

/** Cada botão mostra SÓ a sua carteira — nada de Link, PayPal etc. */
const SO_ESTA: Record<Carteira, Record<string, "always" | "never">> = {
  google_pay: { googlePay: "always", applePay: "never", link: "never", paypal: "never", klarna: "never", amazonPay: "never" },
  apple_pay: { applePay: "always", googlePay: "never", link: "never", paypal: "never", klarna: "never", amazonPay: "never" },
};

/**
 * O Express Checkout avisa quais botões conseguiu mostrar — no `ready`
 * (`availablePaymentMethods`) e no `availablepaymentmethodschange`
 * (`paymentMethods`). Quando NENHUM botão cabe ali, o campo simplesmente não
 * vem (conferido em 10/12/2026: `{elementType:"expressCheckout"}` e mais
 * nada). Então "sem campo" = indisponível — o contrário deixava um espaço vazio
 * no lugar do botão.
 */
/**
 * ⚠️ Os dois eventos usam formatos DIFERENTES (conferido no fixly.company):
 *   ready                         → availablePaymentMethods: { applePay: true }
 *   availablepaymentmethodschange → paymentMethods: { applePay: { available: true } }
 * Ler o segundo com `!!valor` dava "sim" até para `{ available: false }`.
 */
function listaDoEvento(ev: any): Record<string, boolean> | null {
  const disp = ev?.availablePaymentMethods ?? ev?.paymentMethods;
  if (!disp || typeof disp !== "object") return null;
  const lista: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(disp)) {
    lista[k] = v && typeof v === "object" ? !!(v as { available?: boolean }).available : !!v;
  }
  return lista;
}

/**
 * Os dois eventos chegam juntos e um pode vir sem a lista: a primeira lista
 * que aparecer vale, e um evento sem lista não apaga o que já se sabe.
 */
function leitorDeCarteiras(cb: (disp: Record<string, boolean>) => void) {
  let viu = false;
  return (ev: any) => {
    const disp = listaDoEvento(ev);
    if (disp) { viu = true; return cb(disp); }
    if (!viu) cb({});
  };
}

/**
 * Quais carteiras ESTE aparelho/navegador consegue usar — `null` enquanto
 * pergunta. Monta um Express Checkout invisível, só para ler o `ready`.
 *
 * Apple Pay: Safari, iPhone e — via QR code lido pelo iPhone — Chrome, Edge e
 * Firefox do computador. Google Pay: Chrome, Android e outros com a conta
 * Google. A tela mostra as duas opções sempre e desliga a que não houver.
 */
export function useCarteirasDoAparelho(ativo: boolean) {
  const publishable = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  const [tem, setTem] = useState<Record<Carteira, boolean> | null>(null);

  useEffect(() => {
    if (!ativo || !publishable) return;
    let vivo = true;
    let el: StripeElement | null = null;
    const caixa = document.createElement("div");
    caixa.style.cssText = "position:absolute;left:-9999px;top:0;width:320px;height:60px;overflow:hidden";
    caixa.setAttribute("aria-hidden", "true");
    document.body.appendChild(caixa);

    const nada = () => vivo && setTem({ apple_pay: false, google_pay: false });
    const relogio = window.setTimeout(nada, 8000);

    carregarSdk().then((ok) => {
      if (!vivo) return;
      if (!ok || !window.Stripe) return nada();
      try {
        const elements = window.Stripe(publishable).elements({ mode: "payment", amount: 100, currency: "brl" });
        el = elements.create("expressCheckout", {
          paymentMethods: { applePay: "always", googlePay: "always", link: "never", paypal: "never", klarna: "never", amazonPay: "never" },
        });
        const ler = leitorDeCarteiras((disp) => {
          window.clearTimeout(relogio);
          if (vivo) setTem({ apple_pay: !!disp.applePay, google_pay: !!disp.googlePay });
        });
        el.on("ready", ler);
        el.on("availablepaymentmethodschange", ler);
        el.on("loaderror", nada);
        el.mount(caixa);
      } catch {
        nada();
      }
    });

    return () => {
      vivo = false;
      window.clearTimeout(relogio);
      try { el?.destroy(); } catch { /* já desmontado */ }
      caixa.remove();
    };
  }, [ativo, publishable]);

  return tem;
}

export function WalletPayButton({
  requestId,
  carteira,
  total,
  criarCobranca,
  onPago,
}: {
  requestId: string;
  carteira: Carteira;
  /** Total já com a tarifa da carteira (o mesmo que aparece na tela). */
  total: number;
  /** Mantido por compatibilidade; o Express Checkout mostra o nome da conta Stripe. */
  descricao?: string;
  /** Cria a intenção no servidor e devolve o segredo do Stripe. */
  criarCobranca: () => Promise<{ clientSecret?: string; error?: string }>;
  onPago: () => void;
}) {
  const publishable = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  const alvoRef = useRef<HTMLDivElement>(null);
  const [disponivel, setDisponivel] = useState<boolean | null>(null);
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);

  /**
   * As duas funções chegam como literais novos a cada render da tela. Se
   * entrassem nas dependências do efeito, o botão do Stripe seria desmontado e
   * criado de novo a cada render — por isso moram numa ref.
   */
  const acoes = useRef({ criarCobranca, onPago });
  useEffect(() => {
    acoes.current = { criarCobranca, onPago };
  });

  useEffect(() => {
    if (!publishable || !alvoRef.current) return;
    let vivo = true;
    let el: StripeElement | null = null;

    carregarSdk().then((ok) => {
      if (!vivo || !alvoRef.current) return;
      if (!ok || !window.Stripe) return setDisponivel(false);
      const stripe = window.Stripe(publishable);

      /**
       * Intenção "adiada": o valor vai aqui só para a carteira mostrar ao
       * cliente; a PaymentIntent de verdade nasce no servidor DEPOIS da
       * digital/Face ID (no `confirm`), com o MESMO valor — o Stripe recusa
       * se os dois não baterem.
       */
      const elements = stripe.elements({
        mode: "payment",
        amount: Math.round(total * 100),
        currency: "brl",
      });
      el = elements.create("expressCheckout", {
        paymentMethods: SO_ESTA[carteira],
        buttonType: { applePay: "plain", googlePay: "pay" },
        buttonTheme: { applePay: "black", googlePay: "black" },
        buttonHeight: 48,
        emailRequired: true,
      });

      const ler = leitorDeCarteiras((disp) => {
        if (vivo) setDisponivel(!!(carteira === "apple_pay" ? disp.applePay : disp.googlePay));
      });
      el.on("ready", ler);
      el.on("availablepaymentmethodschange", ler);
      el.on("loaderror", () => vivo && setDisponivel(false));

      el.on("confirm", async (ev) => {
        setProcessando(true);
        setErro("");
        const falhou = (msg: string) => {
          try { ev.paymentFailed?.({ reason: "fail" }); } catch { /* janela já fechada */ }
          setErro(msg);
        };
        try {
          const { error: erroEnvio } = await elements.submit();
          if (erroEnvio) return falhou(erroEnvio.message ?? "Não foi possível iniciar o pagamento.");

          const criada = await acoes.current.criarCobranca();
          if (!criada.clientSecret) return falhou(criada.error ?? "Não foi possível iniciar o pagamento.");

          const { error, paymentIntent } = await stripe.confirmPayment({
            elements,
            clientSecret: criada.clientSecret,
            confirmParams: { return_url: window.location.href },
            redirect: "if_required",
          });
          if (error || !paymentIntent) return falhou(error?.message ?? "Pagamento não autorizado.");

          // o servidor reconfere no Stripe antes de dar o serviço como pago
          const res = await confirmWalletPayment(requestId, paymentIntent.id);
          if (!res.ok) return setErro(res.error ?? "Pagamento feito, mas não conseguimos confirmar. Fale com o suporte.");
          acoes.current.onPago();
        } catch (e: any) {
          falhou(e?.message ?? "Não foi possível concluir o pagamento.");
        } finally {
          setProcessando(false);
        }
      });

      el.mount(alvoRef.current);
    });

    return () => {
      vivo = false;
      try { el?.destroy(); } catch { /* já desmontado */ }
    };
  }, [publishable, total, requestId, carteira]);

  if (!publishable || disponivel === false) return null;

  return (
    <div className="space-y-2">
      <div ref={alvoRef} />
      {disponivel === null && (
        <p className="flex items-center justify-center gap-2 text-xs text-gray-light">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando…
        </p>
      )}
      {processando && (
        <p className="flex items-center justify-center gap-2 text-sm text-gray">
          <Loader2 className="h-4 w-4 animate-spin" /> Confirmando o pagamento…
        </p>
      )}
      {erro && <p className="text-sm text-danger">{erro}</p>}
    </div>
  );
}

export function LogoGoogle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

export function LogoApple({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}
