"use client";

import { useEffect } from "react";
import { COOKIE_MODO_APP, MODO_APP_MAX_AGE } from "@/lib/modoApp";

/**
 * Comportamento de app nativo no cliente (ver lib/modoApp.ts).
 *
 * 1. Reserva da detecção: aberto em tela cheia sem o cookie (instalado antes
 *    desta versão) → grava o cookie e liga a classe já, sem esperar recarregar.
 * 2. Zoom de pinça: o iOS ignora `user-scalable=no` em vários casos; o gesto
 *    de pinça chega como `gesturestart` e é cancelado aqui. O toque duplo é
 *    barrado no CSS (`touch-action`).
 *
 * ⚠️ Só vale no app. No site, zoom é acessibilidade e fica liberado.
 */
export function ModoApp() {
  useEffect(() => {
    const html = document.documentElement;
    const telaCheia =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (telaCheia && !html.classList.contains("modo-app")) {
      html.classList.add("modo-app");
      document.cookie = `${COOKIE_MODO_APP}=1; path=/; max-age=${MODO_APP_MAX_AGE}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    }
    if (!html.classList.contains("modo-app")) return;

    const semPinca = (e: Event) => e.preventDefault();
    const semPincaToque = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    document.addEventListener("gesturestart", semPinca, { passive: false });
    document.addEventListener("gesturechange", semPinca, { passive: false });
    document.addEventListener("touchmove", semPincaToque, { passive: false });
    return () => {
      document.removeEventListener("gesturestart", semPinca);
      document.removeEventListener("gesturechange", semPinca);
      document.removeEventListener("touchmove", semPincaToque);
    };
  }, []);

  return null;
}
