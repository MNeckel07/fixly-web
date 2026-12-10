import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { appRole, adminUrl, siteUrl } from "@/lib/appRole";
import { GuiaDeInstalacao } from "@/components/instalar/GuiaDeInstalacao";

/**
 * /instalar — o app instalável do Fixly (uso antecipado).
 *
 * O endereço divulgado é `fixly.fun/instalar` (fora do Google, conhecido só por
 * quem recebe o link). Ele leva direto ao `fixly.company/instalar`, porque o
 * "Adicionar à Tela de Início" precisa acontecer no domínio do sistema: é lá
 * que ficam a sessão e o Apple Pay registrado no Stripe. Instalado a partir do
 * fixly.fun, o ícone abriria o painel da equipe.
 *
 * Sem código de convite (pedido do dono, 10/12/2026): abriu, já vê o passo a passo.
 */
export const metadata: Metadata = {
  title: "Instalar o Fixly",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function InstalarPage() {
  if (appRole((await headers()).get("host")) === "admin") {
    redirect(`${siteUrl()}/instalar`);
  }

  // para quem abre no computador: o QR leva o mesmo link ao celular
  const qr = await QRCode.toDataURL(`${adminUrl()}/instalar`, {
    margin: 1,
    width: 480,
    color: { dark: "#1F2329", light: "#FFFFFF" },
  });

  return (
    <main className="flex-1 bg-canvas pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),2rem)]">
      <div className="mx-auto w-full max-w-md px-5">
        <GuiaDeInstalacao qr={qr} />
      </div>
    </main>
  );
}
