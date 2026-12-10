"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AlignLeft, Check, ChevronLeft, Copy, Download, Ellipsis, EllipsisVertical, RotateCw, Share, SquarePlus } from "lucide-react";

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

export function GuiaDeInstalacao({ qr }: { qr: string }) {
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
        <>
          <Titulo className="mt-8">Abra no celular</Titulo>
          <p className="mt-3 text-[15px] leading-relaxed text-gray">
            O app é instalado no celular. Aponte a câmera para o código.
          </p>
          <div className="mt-6 rounded-[28px] bg-white p-6 ring-1 ring-black/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="Código QR do link de instalação" className="mx-auto aspect-square w-full max-w-[260px]" />
          </div>
        </>
      )}
    </section>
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

/**
 * ⚠️ Nada aqui é clicável — e a tela precisa DEIXAR ISSO CLARO (relato do dono,
 * 10/12/2026: "nenhum botão funciona"). A versão anterior desenhava cada passo
 * num cartão com um ícone num quadradinho, que parecia botão. O iPhone não
 * deixa página nenhuma abrir o "Adicionar à Tela de Início" (nem pelo
 * `navigator.share`, cuja folha não traz essa opção): quem faz é a barra do
 * próprio Safari. Por isso a réplica da barra, com o botão certo destacado.
 */
function PassosIphone() {
  return (
    <>
      <Titulo className="mt-8">Coloque o Fixly na tela de início</Titulo>
      <p className="mt-2 text-[15px] leading-relaxed text-gray">
        É feito pelos botões do Safari, na barra lá embaixo da tela.
      </p>

      <BarraDoSafari />

      <ol className="mt-7">
        <Passo n={1}>
          Toque em <Glifo><AlignLeft className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo> ao lado do endereço. Se
          aparecer <Glifo><Ellipsis className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo>, toque nele.
        </Passo>
        <Passo n={2}>
          Toque em <b className="font-semibold">Compartilhar</b> <Glifo><Share className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo>
        </Passo>
        <Passo n={3}>
          Role a lista e toque em <b className="font-semibold">Adicionar à Tela de Início</b>{" "}
          <Glifo><SquarePlus className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo>
        </Passo>
        <Passo n={4} ultimo>
          Deixe <b className="font-semibold">Abrir como App Web</b> ligado e toque em{" "}
          <b className="font-semibold text-[#0a84ff]">Adicionar</b>.
        </Passo>
      </ol>
    </>
  );
}

/** Desenho da barra do Safari (iOS 26) — ilustração, não controle. */
function BarraDoSafari() {
  return (
    <figure className="pointer-events-none mt-5 rounded-[26px] bg-black/[0.04] px-3 pb-3 pt-4">
      <div aria-hidden className="flex items-center gap-2">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/80 text-gray-light shadow-sm">
          <ChevronLeft className="h-5 w-5" />
        </span>
        <span className="flex h-11 flex-1 items-center gap-3 rounded-full bg-white/80 px-3 text-gray-light shadow-sm">
          <span className="relative grid h-8 w-8 place-items-center rounded-full bg-primary text-ink">
            <span className="fixly-alvo absolute inset-0 rounded-full ring-4 ring-primary/40" />
            <AlignLeft className="relative h-[18px] w-[18px]" strokeWidth={2.25} />
          </span>
          <span className="flex-1 text-center text-sm">fixly.company</span>
          <RotateCw className="h-4 w-4" />
        </span>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/80 text-gray-light shadow-sm">
          <Copy className="h-[18px] w-[18px]" />
        </span>
      </div>
      <figcaption className="mt-3 text-center text-xs text-gray">Desenho da barra do Safari: comece pelo botão destacado.</figcaption>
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

function PassosAndroid() {
  return (
    <>
      <Titulo className="mt-8">Coloque o Fixly na tela de início</Titulo>
      <ol className="mt-5">
        <Passo n={1}>
          Toque no menu <Glifo><EllipsisVertical className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo> do Chrome, no canto de cima.
        </Passo>
        <Passo n={2} ultimo>
          Toque em <b className="font-semibold">Instalar app</b> ou <b className="font-semibold">Adicionar à tela inicial</b>{" "}
          <Glifo><Download className="h-3.5 w-3.5" strokeWidth={2.25} /></Glifo>
        </Passo>
      </ol>
    </>
  );
}

function Titulo({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h1 className={`text-[24px] font-bold leading-tight tracking-tight text-ink ${className}`}>{children}</h1>;
}
