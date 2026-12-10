"use client";

import { useEffect } from "react";

/**
 * Registra o service worker (tela "sem conexão" do app instalável).
 * Só em produção: no `next dev` um SW atrapalharia o recarregamento.
 */
export function RegistrarApp() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* sem SW o app funciona igual — só perde a tela offline */
    });
  }, []);
  return null;
}
