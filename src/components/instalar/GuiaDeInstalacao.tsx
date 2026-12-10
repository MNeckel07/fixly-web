"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, Download, EllipsisVertical, Share, SquarePlus } from "lucide-react";

/**
 * Guia de instalação do app (PWA) — o passo que acontece no fixly.company.
 *
 * iPhone: não existe botão "instalar" que a página possa apertar pelo usuário;
 * o caminho é Compartilhar → Adicionar à Tela de Início. Então a tela MOSTRA
 * esse caminho, com os mesmos ícones que a pessoa vai procurar no Safari.
 * Android: o Chrome entrega o `beforeinstallprompt` e o botão instala de vez.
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

/* ───────────────────────── Passo 1 (fixly.fun) ───────────────────────── */

export function ContinuarNoCelular({ destino, qr }: { destino: string; qr: string }) {
  const plataforma = usePlataforma();
  if (plataforma === null) return null;

  if (plataforma === "outro") {
    return (
      <section>
        <Titulo>Abra no celular</Titulo>
        <p className="mt-3 text-[15px] leading-relaxed text-gray">
          O app é instalado no celular. Aponte a câmera para o código.
        </p>
        <div className="mt-8 rounded-[28px] bg-white p-6 ring-1 ring-black/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="Código QR do convite" className="mx-auto aspect-square w-full max-w-[280px]" />
        </div>
      </section>
    );
  }

  return (
    <section>
      <Titulo>Convite aceito</Titulo>
      <p className="mt-3 text-[15px] leading-relaxed text-gray">
        Falta um passo: abrir o Fixly e colocar o ícone na sua tela de início.
      </p>
      <a
        href={destino}
        className="mt-8 flex h-14 w-full items-center justify-center rounded-2xl bg-ink text-base font-semibold text-white transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
      >
        Continuar
      </a>
    </section>
  );
}

/* ───────────────────────── Passo 2 (fixly.company) ───────────────────────── */

export function GuiaDeInstalacao() {
  const plataforma = usePlataforma();
  const [pedido, setPedido] = useState<PedidoDeInstalacao | null>(null);
  const [instalado, setInstalado] = useState(false);

  useEffect(() => {
    // aberto pelo ícone da tela de início: o guia já cumpriu o papel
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

  async function instalar() {
    if (!pedido) return;
    await pedido.prompt();
    const { outcome } = await pedido.userChoice;
    if (outcome === "accepted") setInstalado(true);
    setPedido(null);
  }

  if (plataforma === null) return null;

  return (
    <section>
      <TelaDeInicio />

      {instalado ? (
        <div className="mt-8 flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-success/15 text-success">
            <Check className="h-4 w-4" strokeWidth={2.5} />
          </span>
          <p className="text-[15px] leading-relaxed text-ink">
            Pronto. Abra o Fixly pelo ícone na tela de início e entre com a sua conta.
          </p>
        </div>
      ) : plataforma === "ios" ? (
        <PassosIphone />
      ) : plataforma === "android" ? (
        pedido ? (
          <button
            onClick={instalar}
            className="mt-8 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-base font-semibold text-white transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
          >
            <Download className="h-5 w-5" /> Instalar o Fixly
          </button>
        ) : (
          <PassosAndroid />
        )
      ) : (
        <p className="mt-8 text-[15px] leading-relaxed text-gray">
          Abra este link no navegador do celular para instalar o app.
        </p>
      )}
    </section>
  );
}

/**
 * O momento da página: a tela de início do celular recebendo o ícone do Fixly.
 * Uma animação só, na chegada — o resto da página fica quieto.
 */
function TelaDeInicio() {
  const vizinhos = Array.from({ length: 11 });
  return (
    <figure
      aria-hidden
      className="relative mx-auto aspect-[4/3] w-full overflow-hidden rounded-[32px] bg-ink px-7 pt-7 shadow-[0_24px_48px_-24px_rgba(31,35,41,0.55)]"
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

function PassosIphone() {
  return (
    <>
      <Titulo className="mt-8">Coloque o Fixly na tela de início</Titulo>
      <ol className="mt-5 space-y-3">
        <Passo n={1} icone={<Share className="h-[18px] w-[18px]" />}>
          Toque em <b className="font-semibold">Compartilhar</b> no Safari. No iOS 26, ele fica dentro do botão{" "}
          <b className="font-semibold">•••</b>.
        </Passo>
        <Passo n={2} icone={<SquarePlus className="h-[18px] w-[18px]" />}>
          Escolha <b className="font-semibold">Adicionar à Tela de Início</b>. Se não aparecer, role a lista para
          baixo.
        </Passo>
        <Passo n={3} icone={<span className="text-[13px] font-semibold text-[#0a84ff]">Adicionar</span>}>
          Toque em <b className="font-semibold">Adicionar</b>, no canto de cima.
        </Passo>
      </ol>
    </>
  );
}

function PassosAndroid() {
  return (
    <>
      <Titulo className="mt-8">Coloque o Fixly na tela de início</Titulo>
      <ol className="mt-5 space-y-3">
        <Passo n={1} icone={<EllipsisVertical className="h-[18px] w-[18px]" />}>
          Toque no menu <b className="font-semibold">⋮</b> do Chrome, no canto de cima.
        </Passo>
        <Passo n={2} icone={<Download className="h-[18px] w-[18px]" />}>
          Escolha <b className="font-semibold">Instalar app</b> ou <b className="font-semibold">Adicionar à tela inicial</b>.
        </Passo>
      </ol>
    </>
  );
}

function Passo({ n, icone, children }: { n: number; icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-ink">
        {n}
      </span>
      <p className="flex-1 text-[15px] leading-snug text-ink">{children}</p>
      <span className="grid h-10 min-w-10 shrink-0 place-items-center rounded-xl bg-canvas px-2 text-ink ring-1 ring-black/5">
        {icone}
      </span>
    </li>
  );
}

function Titulo({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h1 className={`text-[24px] font-bold leading-tight tracking-tight text-ink ${className}`}>{children}</h1>;
}
