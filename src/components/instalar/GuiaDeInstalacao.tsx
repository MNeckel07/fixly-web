"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, Download, EllipsisVertical, Settings } from "lucide-react";

/**
 * Página de DOWNLOAD do app (pedido do dono, 10/12/2026: "não quero atalho,
 * quero o download do app").
 *
 * iPhone: "Baixar o app" baixa o perfil `.mobileconfig` (mesmo processo do app
 *   do RH DVN — sem conta Apple Developer, sem App Store). Depois: Ajustes ›
 *   Perfil Baixado › Instalar. Só o Safari instala perfil; em outro navegador
 *   a tela pede para abrir no Safari.
 * Android: o Chrome instala o app de verdade (WebAPK, aparece na gaveta de
 *   apps) pelo `beforeinstallprompt` — só no domínio do app, por isso no
 *   fixly.fun o botão leva ao fixly.company/instalar.
 */

type Plataforma = "ios" | "android" | "outro";

function lerPlataforma(): Plataforma {
  const ua = navigator.userAgent;
  // iPadOS se apresenta como Mac; o toque denuncia
  const ipad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || ipad) return "ios";
  if (/Android/.test(ua)) return "android";
  return "outro";
}

const nada = () => () => {};
/** Plataforma só existe no navegador; no servidor fica `null` (sem piscar). */
function usePlataforma(): Plataforma | null {
  return useSyncExternalStore(nada, lerPlataforma, () => null);
}

/** Chrome/Firefox/Edge do iPhone não instalam perfil — só o Safari. */
function foraDoSafari(): boolean {
  return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(navigator.userAgent);
}

function jaInstalado(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

type PedidoDeInstalacao = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function GuiaDeInstalacao({ qr, androidEm }: { qr: string; androidEm: string | null }) {
  const plataforma = usePlataforma();
  const [pedido, setPedido] = useState<PedidoDeInstalacao | null>(null);
  const [instalado, setInstalado] = useState(false);
  const [baixou, setBaixou] = useState(false);

  useEffect(() => {
    // aberto pelo ícone da tela de início: a página já cumpriu o papel
    if (jaInstalado()) {
      window.location.replace("/app");
      return;
    }
    const guardar = (e: Event) => {
      e.preventDefault();
      setPedido(e as PedidoDeInstalacao);
    };
    const pronto = () => setInstalado(true);
    window.addEventListener("beforeinstallprompt", guardar);
    window.addEventListener("appinstalled", pronto);
    return () => {
      window.removeEventListener("beforeinstallprompt", guardar);
      window.removeEventListener("appinstalled", pronto);
    };
  }, []);

  async function instalarAndroid() {
    if (!pedido) return;
    await pedido.prompt();
    const { outcome } = await pedido.userChoice;
    if (outcome === "accepted") setInstalado(true);
    setPedido(null);
  }

  if (plataforma === null) return null;

  if (plataforma === "outro") {
    return (
      <section>
        <TelaDeInicio />
        <Titulo className="mt-8">Baixe o app no celular</Titulo>
        <p className="mt-3 text-[15px] leading-relaxed text-gray">Aponte a câmera do celular para o código.</p>
        <div className="mt-6 rounded-[28px] bg-white p-6 ring-1 ring-black/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="Código QR da página de download" className="mx-auto aspect-square w-full max-w-[260px]" />
        </div>
      </section>
    );
  }

  return (
    <section>
      <TelaDeInicio />
      <Titulo className="mt-8">Baixe o app do Fixly</Titulo>

      {instalado ? (
        <Pronto />
      ) : plataforma === "ios" ? (
        foraDoSafari() ? (
          <p className="mt-4 rounded-2xl bg-white p-4 text-[15px] leading-relaxed text-ink ring-1 ring-black/5">
            Abra esta página no <b className="font-semibold">Safari</b> para baixar o app. Os outros navegadores do
            iPhone não instalam apps.
          </p>
        ) : (
          <>
            <BotaoBaixar href="/instalar/perfil" onClick={() => setBaixou(true)} download />
            <ol className="mt-8">
              <Passo n={1}>
                Toque em <b className="font-semibold">Permitir</b> no aviso do iPhone.
              </Passo>
              <Passo n={2}>
                Abra os <b className="font-semibold">Ajustes</b> <Glifo><Settings className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo>
                e toque em <b className="font-semibold">Perfil Baixado</b>, logo no topo.
              </Passo>
              <Passo n={3}>
                Toque em <b className="font-semibold">Instalar</b> e digite o código do iPhone. O aviso &ldquo;Não
                verificado&rdquo; é normal: o app não passa pela App Store.
              </Passo>
              <Passo n={4} ultimo>
                Pronto: o Fixly aparece na tela de início.
              </Passo>
            </ol>
            {baixou && (
              <p className="mt-6 text-sm leading-relaxed text-gray">
                Não achou o Perfil Baixado? Em Ajustes › Geral › VPN e Gerenciamento de Dispositivos.
              </p>
            )}
          </>
        )
      ) : androidEm ? (
        <BotaoBaixar href={androidEm} />
      ) : pedido ? (
        <BotaoBaixar onClick={instalarAndroid} />
      ) : (
        <ol className="mt-6">
          <Passo n={1}>
            Toque no menu <Glifo><EllipsisVertical className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo> do Chrome, no canto de cima.
          </Passo>
          <Passo n={2} ultimo>
            Toque em <b className="font-semibold">Instalar app</b>.
          </Passo>
        </ol>
      )}
    </section>
  );
}

function BotaoBaixar({ href, onClick, download }: { href?: string; onClick?: () => void; download?: boolean }) {
  const classe =
    "mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-base font-semibold text-white transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/50";
  const conteudo = (
    <>
      <Download className="h-5 w-5" strokeWidth={2.25} /> Baixar o app
    </>
  );
  return href ? (
    <a href={href} onClick={onClick} download={download ? "Fixly.mobileconfig" : undefined} className={classe}>
      {conteudo}
    </a>
  ) : (
    <button onClick={onClick} className={classe}>
      {conteudo}
    </button>
  );
}

function Pronto() {
  return (
    <div className="mt-6 flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-success/15 text-success">
        <Check className="h-4 w-4" strokeWidth={2.5} />
      </span>
      <p className="text-[15px] leading-relaxed text-ink">
        Pronto. Abra o Fixly pelo ícone na tela de início e entre com a sua conta.
      </p>
    </div>
  );
}

/**
 * O momento da página: a tela de início do celular recebendo o ícone do Fixly.
 * Uma animação só, na chegada — o resto da página fica quieto.
 */
function TelaDeInicio() {
  const vizinhos = Array.from({ length: 7 });
  return (
    <figure
      aria-hidden
      className="relative mx-auto aspect-[16/9] w-full overflow-hidden rounded-[28px] bg-ink px-7 pt-6 shadow-[0_24px_48px_-24px_rgba(31,35,41,0.55)]"
    >
      {/* papel de parede: a dobra amarela do símbolo, grande e cortada */}
      <div className="absolute -right-16 -top-20 h-64 w-72 rotate-[-12deg] rounded-[48%_52%_40%_60%] bg-primary/90" />
      <div className="absolute -left-10 top-28 h-56 w-64 rotate-[8deg] rounded-[60%_40%_55%_45%] bg-ink-soft" />

      <div className="relative grid grid-cols-4 gap-x-5 gap-y-4">
        {vizinhos.map((_, i) => (
          <span key={i} className="aspect-square rounded-[22%] bg-white/15 backdrop-blur-[2px]" />
        ))}
        <span className="relative flex flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/app/icon-192.png"
            alt=""
            className="fixly-icone-chega aspect-square w-full rounded-[22%] shadow-lg ring-1 ring-black/10"
          />
          <span className="fixly-icone-chega mt-1 text-[10px] font-medium text-white">Fixly</span>
        </span>
      </div>
    </figure>
  );
}

function Glifo({ children }: { children: React.ReactNode }) {
  return (
    <span className="mx-0.5 inline-grid h-6 w-6 place-items-center rounded-md bg-black/[0.06] align-[-6px] text-ink">
      {children}
    </span>
  );
}

function Passo({ n, ultimo = false, children }: { n: number; ultimo?: boolean; children: React.ReactNode }) {
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!ultimo && <span aria-hidden className="absolute left-[15px] top-9 bottom-1 w-0.5 rounded bg-black/[0.08]" />}
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">
        {n}
      </span>
      <p className="pt-1 text-[16px] leading-relaxed text-ink">{children}</p>
    </li>
  );
}

function Titulo({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h1 className={`text-[24px] font-bold leading-tight tracking-tight text-ink ${className}`}>{children}</h1>;
}
