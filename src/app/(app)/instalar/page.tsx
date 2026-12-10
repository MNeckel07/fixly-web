import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { appRole, adminUrl, siteUrl } from "@/lib/appRole";
import { GuiaDeInstalacao } from "@/components/instalar/GuiaDeInstalacao";

/**
 * /instalar — o app instalável do Fixly (uso antecipado).
 *
 * O endereço divulgado é `fixly.fun/instalar` (fora do Google, conhecido só por
 * quem recebe o link). Sem código de convite (pedido do dono, 10/12/2026).
 *
 * iPhone: botão "Baixar o app" → perfil `.mobileconfig` (ver `perfil/route.ts`),
 *   que funciona igual nos dois domínios: o ícone sempre abre o fixly.company.
 * Android: a instalação do Chrome só vale no domínio do próprio app, então no
 *   fixly.fun o botão leva ao fixly.company/instalar, onde ele instala de vez.
 */
export const metadata: Metadata = {
  title: "Instalar o Fixly",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function InstalarPage() {
  const noPainel = appRole((await headers()).get("host")) === "admin";

  // para quem abre no computador: o QR leva o mesmo link ao celular
  const qr = await QRCode.toDataURL(`${adminUrl()}/instalar`, {
    margin: 1,
    width: 480,
    color: { dark: "#1F2329", light: "#FFFFFF" },
  });

  return (
    <main className="flex-1 bg-canvas pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),2rem)]">
      <div className="mx-auto w-full max-w-md px-5">
        <GuiaDeInstalacao qr={qr} androidEm={noPainel ? `${siteUrl()}/instalar` : null} />
      </div>
    </main>
  );
}
