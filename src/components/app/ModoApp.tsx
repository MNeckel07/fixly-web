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

    /**
     * Tela que cabe inteira não "estica". O iOS puxa a página toda (efeito
     * elástico) mesmo sem nada para rolar, e com `overscroll-behavior` não
     * resolve no ícone da tela de início: no login dava para arrastar para
     * cima e para baixo sem mudar nada — cara de site.
     *
     * A decisão é tomada UMA vez por gesto (no 1º movimento): o arrasto passa
     * se, no caminho do dedo, existir algo que role de verdade (a página
     * maior que a tela, uma lista, um carrossel) — ou se o teclado estiver
     * aberto (aí o iOS precisa mover a tela até o campo).
     */
    let decidido: boolean | null = null;
    const rola = (el: Element) => {
      const cs = getComputedStyle(el);
      const y = /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
      const x = /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
      return y || x;
    };
    const podeArrastar = (alvo: EventTarget | null) => {
      const vv = window.visualViewport;
      if (vv && vv.height < window.innerHeight - 1) return true; // teclado aberto
      const raiz = document.scrollingElement ?? html;
      if (raiz.scrollHeight > window.innerHeight + 1) return true; // a página rola
      let el = alvo instanceof Element ? alvo : null;
      while (el && el !== document.body && el !== html) {
        if (el.matches("input[type=range], [data-arrasto]") || rola(el)) return true;
        el = el.parentElement;
      }
      return false;
    };
    const inicio = () => { decidido = null; };
    const movimento = (e: TouchEvent) => {
      if (e.touches.length > 1) return e.preventDefault(); // pinça
      if (decidido === null) decidido = podeArrastar(e.target);
      if (!decidido && e.cancelable) e.preventDefault();
    };

    document.addEventListener("gesturestart", semPinca, { passive: false });
    document.addEventListener("gesturechange", semPinca, { passive: false });
    document.addEventListener("touchstart", inicio, { passive: true });
    document.addEventListener("touchmove", movimento, { passive: false });
    return () => {
      document.removeEventListener("gesturestart", semPinca);
      document.removeEventListener("gesturechange", semPinca);
      document.removeEventListener("touchstart", inicio);
      document.removeEventListener("touchmove", movimento);
    };
  }, []);

  return null;
}
