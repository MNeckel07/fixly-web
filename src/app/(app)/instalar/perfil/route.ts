import { readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { siteUrl } from "@/lib/appRole";

/**
 * O "DOWNLOAD DO APP" NO IPHONE — perfil de configuração (.mobileconfig).
 *
 * Mesmo processo do app do RH DVN: o dono não paga a conta Apple Developer
 * (US$ 99/ano) e não publica na App Store, e sem ela a Apple não deixa nenhum
 * app nativo ser instalado por download. O que o iPhone ACEITA baixar de um
 * site é um perfil: a pessoa toca em "Baixar o app", vai em Ajustes › Perfil
 * Baixado › Instalar, e o Fixly aparece na tela de início com ícone próprio,
 * abrindo em tela cheia (`FullScreen`), sem barra do Safari.
 * `IgnoreManifestScope` (iOS 14+): navegar para fora do escopo (pagamento,
 * outro domínio) continua dentro do app, sem a barra de "voltar" do Safari.
 *
 * O app aberto pelo ícone é o fixly.company (`siteUrl()`), de onde quer que o
 * perfil tenha sido baixado — no fixly.fun, que é o endereço divulgado, o ícone
 * abriria o painel da equipe.
 *
 * O iPhone mostra "Não verificado" porque o perfil não é assinado por
 * certificado de uma autoridade; ele só cria o ícone e não mexe em mais nada
 * (`IsRemovable`: apaga como qualquer app).
 */
export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function GET() {
  const icone = (await readFile(path.join(process.cwd(), "public/app/apple-touch-180.png"))).toString("base64");
  const uuid = () => randomUUID().toUpperCase();
  const url = esc(`${siteUrl()}/app?origem=app`);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><array><dict>
<key>FullScreen</key><true/><key>IgnoreManifestScope</key><true/><key>Icon</key><data>${icone}</data><key>IsRemovable</key><true/>
<key>Label</key><string>Fixly</string><key>Precomposed</key><true/>
<key>PayloadIdentifier</key><string>company.fixly.app.webclip</string><key>PayloadType</key><string>com.apple.webClip.managed</string>
<key>PayloadUUID</key><string>${uuid()}</string><key>PayloadVersion</key><integer>1</integer>
<key>URL</key><string>${url}</string>
</dict></array>
<key>PayloadDisplayName</key><string>Fixly</string>
<key>PayloadDescription</key><string>Instala o app Fixly na tela de início.</string>
<key>PayloadIdentifier</key><string>company.fixly.app</string><key>PayloadOrganization</key><string>Fixly</string>
<key>PayloadRemovalDisallowed</key><false/><key>PayloadType</key><string>Configuration</string>
<key>PayloadUUID</key><string>${uuid()}</string><key>PayloadVersion</key><integer>1</integer>
</dict></plist>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/x-apple-aspen-config",
      "Content-Disposition": 'attachment; filename="Fixly.mobileconfig"',
      "Cache-Control": "no-store",
    },
  });
}
