"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Check, Clock, Loader2, RefreshCw } from "lucide-react";
import { checkPaymentStatus } from "@/app/(app)/app/contratante/pay.actions";

/**
 * Tela do PIX: QR + copia-e-cola, e conferência automática do pagamento.
 *
 * A confirmação oficial vem pelo webhook do Mercado Pago. Este polling é a
 * rede de segurança: se o webhook atrasar ou falhar, o cliente não fica preso
 * olhando o QR — a própria tela pergunta ao gateway se já caiu.
 */
export function PixPanel({
  requestId,
  qrCode,
  qrCodeBase64,
  expiresAt,
  sandbox = false,
  busy = false,
  erro = "",
  onTrocarMetodo,
  onSimular,
}: {
  requestId: string;
  qrCode: string;
  qrCodeBase64?: string;
  expiresAt?: string;
  /** Gateway em modo de teste: o QR é válido na forma e o banco recusa. */
  sandbox?: boolean;
  busy?: boolean;
  erro?: string;
  /** Encerra esta cobrança e volta para a escolha do meio de pagamento. */
  onTrocarMetodo?: () => void;
  /** 🧪 Só em ambiente de teste: confirma o pagamento sem o banco. */
  onSimular?: () => void;
}) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [expirou, setExpirou] = useState(false);

  useEffect(() => {
    let alive = true;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      setChecking(true);
      const res = await checkPaymentStatus(requestId);
      if (!alive) return;
      setChecking(false);
      if (res.status === "retido") {
        clearInterval(timer);
        router.refresh();
      } else if (res.status === "recusado") {
        /**
         * A cobrança morreu (venceu ou foi cancelada — o MP responde
         * `cancelled` nos dois casos). Sem isto a tela seguia dizendo
         * "aguardando o pagamento" para sempre, em cima de um QR que já não
         * era pagável por ninguém.
         *
         * ⚠️ `desconhecido` NÃO ENTRA AQUI, e a diferença é grande.
         * "Desconhecido" quer dizer *não consegui descobrir* — gateway fora do
         * ar, consulta que falhou, linha que a consulta não achou. Tratar isso
         * como "expirou" faz a tela mandar o cliente gerar outra cobrança em
         * cima de um Pix que continua pagável: ele paga o QR novo, o antigo
         * segue de pé no app do banco, e o serviço passa a ter dois caminhos
         * de pagamento. Na dúvida, a tela espera — quem decide que a cobrança
         * acabou é o gateway, dizendo isso com todas as letras.
         */
        clearInterval(timer);
        setExpirou(true);
        router.refresh();
      }
    }, 5000);
    return () => { alive = false; clearInterval(timer); };
  }, [requestId, router]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(qrCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* navegador sem permissão de clipboard */ }
  }

  return (
    <div className="bg-white rounded-2xl border border-primary/40 p-5">
      <h2 className="font-semibold text-ink">Pague com Pix para contratar</h2>
      <p className="text-sm text-gray-light mt-0.5 mb-4">
        Escaneie o QR no app do seu banco ou use o copia-e-cola. A confirmação é automática.
      </p>

      {qrCodeBase64 && (
        <div className="flex justify-center mb-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`data:image/png;base64,${qrCodeBase64}`}
            alt="QR Code do Pix"
            className="h-52 w-52 rounded-xl border border-black/5 bg-white p-2"
          />
        </div>
      )}

      <label className="text-xs text-gray-light">Pix copia-e-cola</label>
      <div className="flex gap-2 mt-1">
        <input
          readOnly
          value={qrCode}
          onFocus={(e) => e.currentTarget.select()}
          className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-black/10 bg-canvas text-xs text-gray outline-none"
        />
        <button
          onClick={copy}
          className="shrink-0 inline-flex items-center gap-1.5 h-11 px-4 rounded-xl bg-ink text-white text-sm font-semibold hover:bg-ink-soft"
        >
          {copied ? <><Check className="h-4 w-4" /> Copiado</> : <><Copy className="h-4 w-4" /> Copiar</>}
        </button>
      </div>

      <div className="flex items-center gap-2 mt-4 text-sm text-gray">
        {expirou ? (
          <Clock className="h-4 w-4 text-danger" />
        ) : checking ? (
          <Loader2 className="h-4 w-4 animate-spin text-primary-dark" />
        ) : (
          <Clock className="h-4 w-4 text-gray-light" />
        )}
        <span>{expirou ? "Esta cobrança expirou. Gere outra para pagar." : "Aguardando o pagamento…"}</span>
        {expiresAt && !expirou && (
          <span className="ml-auto text-xs text-gray-light">
            vence {new Date(expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
      </div>

      {erro && <p className="text-sm text-danger mt-3">{erro}</p>}

      {/*
        SAÍDA SEMPRE VISÍVEL. Um cliente que abriu o Pix e mudou de ideia não
        pode depender de adivinhar que basta mandar pagar de novo — era assim
        que o pedido travava entre dois meios de pagamento.
      */}
      {onTrocarMetodo && (
        <button
          onClick={onTrocarMetodo}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 h-11 mt-3 rounded-xl border border-black/10 text-sm font-medium text-gray hover:text-ink hover:bg-black/[0.03] transition disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" /> Trocar forma de pagamento
        </button>
      )}

      {/*
        AMBIENTE DE TESTE. O Mercado Pago com credencial `TEST-` gera um BR Code
        válido na forma e ligado a uma conta de teste: o app do banco lê e
        responde "esse código não existe". Não é defeito do Fixly — e ficar
        calado sobre isso já custou duas rodadas de investigação.
      */}
      {sandbox && (
        <div className="mt-4 rounded-xl border border-dashed border-black/15 bg-canvas p-3">
          <p className="text-[11px] text-gray-light">
            <strong className="text-gray">Ambiente de teste.</strong> Este QR é gerado com credencial de
            sandbox do Mercado Pago — nenhum app de banco consegue pagá-lo, e a mensagem que aparece lá é
            “esse código não existe”. Em produção, o mesmo código é pago normalmente.
          </p>
          {onSimular && (
            <button
              onClick={onSimular}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 h-10 mt-3 rounded-xl bg-ink text-white text-sm font-semibold hover:bg-ink-soft transition disabled:opacity-50"
            >
              <Check className="h-4 w-4" /> Confirmar pagamento (teste)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
