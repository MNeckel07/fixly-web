import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import { RegistrarApp } from "@/components/instalar/RegistrarApp";
import { ModoApp } from "@/components/app/ModoApp";
import { emModoApp } from "@/lib/modoAppServidor";

/**
 * No SITE o zoom fica liberado (acessibilidade). No APP instalado, não: app
 * nativo não tem pinça — e o zoom era um dos sinais de "isto é um site"
 * (ver lib/modoApp.ts). O gesto também é barrado no <ModoApp/>, porque o iOS
 * nem sempre respeita esta meta.
 */
export async function generateViewport(): Promise<Viewport> {
  const app = await emModoApp();
  return {
    width: "device-width",
    initialScale: 1,
    maximumScale: app ? 1 : 5,
    ...(app ? { userScalable: false } : {}),
    // ocupa a tela toda no app instalado; as margens do notch/indicador de
    // início entram por `env(safe-area-inset-*)` no cabeçalho e nas abas
    viewportFit: "cover",
    themeColor: "#FFFFFF",
  };
}

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

/**
 * O mesmo código serve dois domínios (ver `lib/appRole.ts`). O painel não deve
 * se anunciar como o produto — nem para quem olha a aba do navegador, nem para
 * buscador nenhum: `noindex` para o Google jamais listar o endereço da equipe.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { headers } = await import("next/headers");
  const { appRole } = await import("@/lib/appRole");
  const painel = appRole((await headers()).get("host")) === "admin";

  if (painel) {
    return {
      title: "Painel · Fixly",
      description: "Área restrita da equipe Fixly.",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: "Fixly — Serviços sob demanda",
    description:
      "Plataforma que conecta contratantes e prestadores de serviços domésticos com preço estimado na hora.",
    // "Adicionar à Tela de Início" no iPhone vira app de tela cheia
    appleWebApp: { capable: true, title: "Fixly", statusBarStyle: "default" },
    // ⚠️ O Next 16 troca a meta da Apple pela genérica `mobile-web-app-capable`.
    // O iPhone (e o perfil do rh-dvn, que abre como app) usa a da Apple.
    other: { "apple-mobile-web-app-capable": "yes" },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${poppins.variable} h-full${(await emModoApp()) ? " modo-app" : ""}`}>
      <body className="min-h-full flex flex-col antialiased">
        {children}
        <RegistrarApp />
        <ModoApp />
      </body>
    </html>
  );
}
