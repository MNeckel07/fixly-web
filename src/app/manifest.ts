import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { appRole } from "@/lib/appRole";

/**
 * Manifesto do app instalável (PWA). É ele que transforma o "Adicionar à Tela
 * de Início" em app: ícone próprio, tela cheia, sem a barra do navegador.
 *
 * Lê o host porque o mesmo código serve o painel (fixly.fun): lá o atalho
 * precisa abrir o /admin, não o app dos clientes (que dá 404 no painel).
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const painel = appRole((await headers()).get("host")) === "admin";

  const icons: MetadataRoute.Manifest["icons"] = [
    { src: "/app/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/app/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/app/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ];

  if (painel) {
    return {
      name: "Painel Fixly",
      short_name: "Painel",
      start_url: "/admin",
      scope: "/",
      display: "standalone",
      background_color: "#1F2329",
      theme_color: "#1F2329",
      icons,
    };
  }

  return {
    id: "/app",
    name: "Fixly",
    short_name: "Fixly",
    description: "Serviços para a sua casa, com preço na hora.",
    lang: "pt-BR",
    start_url: "/app?origem=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAFAFA",
    theme_color: "#FFFFFF",
    categories: ["lifestyle", "business"],
    icons,
  };
}
