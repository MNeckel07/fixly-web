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

type StripeJs = {
  paymentRequest(opts: Record<string, unknown>): StripePaymentRequest;
  elements(): { create(tipo: string, opts: Record<string, unknown>): StripeElement };
  confirmCardPayment(
    clientSecret: string,
    dados: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ): Promise<{ error?: { message?: string }; paymentIntent?: { id: string; status: string } }>;
};
type StripePaymentRequest = {
  canMakePayment(): Promise<Record<string, boolean> | null>;
  on(evento: string, cb: (ev: any) => void): void;
};
type StripeElement = { mount(alvo: HTMLElement): void; on(e: string, cb: () => void): void };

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

const SO_ESTA: Record<Carteira, string[]> = {
  google_pay: ["applePay", "link", "browserCard"],
  apple_pay: ["googlePay", "link", "browserCard"],
};

/**
 * Quais carteiras ESTE aparelho consegue usar — `null` enquanto pergunta.
 *
 * O Apple Pay só existe no Safari/iPhone; o Google Pay, no Chrome com cartão
 * salvo ou no Android. A tela mostra as duas opções sempre, mas desliga a que
 * o aparelho não tem: escolher uma carteira e não ver botão nenhum é pior.
 */
export function useCarteirasDoAparelho(ativo: boolean) {
  const publishable = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  const [tem, setTem] = useState<Record<Carteira, boolean> | null>(null);

  useEffect(() => {
    if (!ativo || !publishable) return;
    let vivo = true;
    carregarSdk().then((ok) => {
      if (!vivo) return;
      if (!ok || !window.Stripe) return setTem({ apple_pay: false, google_pay: false });
      const pr = window.Stripe(publishable).paymentRequest({
        country: "BR",
        currency: "brl",
        total: { label: "Fixly", amount: 100 },
        disableWallets: ["link", "browserCard"],
      });
      pr.canMakePayment()
        .then((r) => vivo && setTem({ apple_pay: !!r?.applePay, google_pay: !!r?.googlePay }))
        .catch(() => vivo && setTem({ apple_pay: false, google_pay: false }));
    });
    return () => { vivo = false; };
  }, [ativo, publishable]);

  return tem;
}

export function WalletPayButton({
  requestId,
  carteira,
  total,
  descricao,
  criarCobranca,
  onPago,
}: {
  requestId: string;
  carteira: Carteira;
  /** Total já com a tarifa da carteira (o mesmo que aparece na tela). */
  total: number;
  descricao: string;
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

    carregarSdk().then((ok) => {
      if (!vivo || !ok || !window.Stripe) return setDisponivel(false);
      const stripe = window.Stripe(publishable);

      const pr = stripe.paymentRequest({
        country: "BR",
        currency: "brl",
        total: { label: descricao.slice(0, 60) || "Serviço Fixly", amount: Math.round(total * 100) },
        requestPayerName: true,
        requestPayerEmail: true,
        disableWallets: SO_ESTA[carteira],
      });

      pr.canMakePayment().then((resultado) => {
        if (!vivo) return;
        const pode = carteira === "apple_pay" ? resultado?.applePay : resultado?.googlePay;
        if (!pode) return setDisponivel(false);
        setDisponivel(true);

        const botao = stripe.elements().create("paymentRequestButton", {
          paymentRequest: pr,
          style: { paymentRequestButton: { type: "default", theme: "dark", height: "48px" } },
        });
        if (alvoRef.current) botao.mount(alvoRef.current);
      });

      /**
       * O evento traz o meio de pagamento já autorizado pelo aparelho. A
       * ordem importa: criamos a intenção no servidor SÓ agora, quando já há
       * intenção real de pagar — assim não fica cobrança pendente atoa no
       * Stripe para quem só abriu a tela.
       */
      pr.on("paymentmethod", async (ev: any) => {
        setProcessando(true);
        setErro("");
        try {
          const criada = await acoes.current.criarCobranca();
          if (!criada.clientSecret) {
            ev.complete("fail");
            setErro(criada.error ?? "Não foi possível iniciar o pagamento.");
            return;
          }

          const { error, paymentIntent } = await stripe.confirmCardPayment(
            criada.clientSecret,
            { payment_method: ev.paymentMethod.id },
            { handleActions: false },
          );
          if (error) {
            ev.complete("fail");
            setErro(error.message ?? "Pagamento não autorizado.");
            return;
          }
          ev.complete("success");

          // o servidor reconfere no Stripe antes de dar o serviço como pago
          const res = await confirmWalletPayment(requestId, paymentIntent!.id);
          if (!res.ok) return setErro(res.error ?? "Pagamento feito, mas não conseguimos confirmar. Fale com o suporte.");
          acoes.current.onPago();
        } catch (e: any) {
          try { ev.complete("fail"); } catch { /* o evento pode já ter sido fechado */ }
          setErro(e?.message ?? "Não foi possível concluir o pagamento.");
        } finally {
          setProcessando(false);
        }
      });
    });

    return () => { vivo = false; };
  }, [publishable, total, descricao, requestId, carteira]);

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

/* Marcas das carteiras, no seletor de pagamento (o botão final é do Stripe). */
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
