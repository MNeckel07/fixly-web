import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { appRole, adminUrl, siteUrl } from "@/lib/appRole";
import { conviteValido, convitesAbertos, tokenDeInstalacao, tokenValido } from "@/lib/convite";
import { ContinuarNoCelular, GuiaDeInstalacao } from "@/components/instalar/GuiaDeInstalacao";

/**
 * /instalar — o app instalável do Fixly (uso antecipado, por convite).
 *
 * Um endereço, dois papéis (ver `lib/convite.ts`):
 *   • fixly.fun     → porta de entrada: pede o código e manda para o passo 2;
 *   • fixly.company → o passo de instalar de fato, só com token válido.
 */
export const metadata: Metadata = {
  title: "Instalar o Fixly",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Busca = Promise<{ convite?: string; c?: string; erro?: string }>;

export default async function InstalarPage({ searchParams }: { searchParams: Busca }) {
  const busca = await searchParams;
  const role = appRole((await headers()).get("host"));

  if (role === "admin") {
    const codigo = busca.convite?.trim().toUpperCase() ?? "";
    if (!conviteValido(codigo)) {
      return <Porta erro={!!codigo} fechado={!convitesAbertos()} codigo={codigo} />;
    }
    const token = tokenDeInstalacao();
    const destino = `${siteUrl()}/instalar?c=${encodeURIComponent(token ?? "")}`;
    const qr = await QRCode.toDataURL(`${adminUrl()}/instalar?convite=${encodeURIComponent(codigo)}`, {
      margin: 1,
      width: 480,
      color: { dark: "#1F2329", light: "#FFFFFF" },
    });
    return (
      <Moldura>
        <ContinuarNoCelular destino={destino} qr={qr} />
      </Moldura>
    );
  }

  if (!tokenValido(busca.c)) {
    return (
      <Moldura>
        <Cabecalho titulo="Instalação por convite" />
        <p className="mt-3 text-[15px] leading-relaxed text-gray">
          Este link venceu ou não é válido. Peça um convite novo para quem te chamou para testar o app.
        </p>
      </Moldura>
    );
  }

  return (
    <Moldura>
      <GuiaDeInstalacao />
    </Moldura>
  );
}

function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex-1 bg-canvas pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),2rem)]">
      <div className="mx-auto w-full max-w-md px-5">{children}</div>
    </main>
  );
}

function Cabecalho({ titulo }: { titulo: string }) {
  return (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/app/icon-192.png" alt="" width={48} height={48} className="h-12 w-12 rounded-[14px] shadow-sm ring-1 ring-black/5" />
      <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink">{titulo}</h1>
    </div>
  );
}

function Porta({ erro, fechado, codigo }: { erro: boolean; fechado: boolean; codigo: string }) {
  return (
    <Moldura>
      <Cabecalho titulo="Instale o Fixly" />
      <p className="mt-3 text-[15px] leading-relaxed text-gray">
        O app está em teste com um grupo convidado. Digite o código que você recebeu.
      </p>

      {fechado ? (
        <p className="mt-8 rounded-2xl bg-white p-4 text-[15px] text-gray ring-1 ring-black/5">
          Os convites ainda não foram abertos.
        </p>
      ) : (
        <form method="get" action="/instalar" className="mt-8 space-y-3">
          <label htmlFor="convite" className="block text-sm font-medium text-ink">
            Código do convite
          </label>
          <input
            id="convite"
            name="convite"
            required
            defaultValue={codigo}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="h-14 w-full rounded-2xl border border-black/10 bg-white px-4 text-[17px] font-semibold tracking-wide text-ink outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/25"
          />
          {erro && (
            <p role="alert" className="text-sm text-danger">
              Código não encontrado. Confira com quem te convidou.
            </p>
          )}
          <button
            type="submit"
            className="h-14 w-full rounded-2xl bg-ink text-base font-semibold text-white transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
          >
            Continuar
          </button>
        </form>
      )}
    </Moldura>
  );
}
