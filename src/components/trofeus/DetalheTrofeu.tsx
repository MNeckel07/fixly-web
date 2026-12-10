"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { iconeBloqueado, regra, type Trofeu } from "@/lib/trofeus";
import { Trofeu3D } from "./Trofeu3D";

const dataBR = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });

/**
 * Um troféu aberto: o ganho gira em 3D; o que falta aparece em cinza com a
 * regra. Portal no body pelo mesmo motivo do ConfirmDialog (o cabeçalho tem
 * backdrop-blur e prenderia o `fixed`).
 */
export function DetalheTrofeu({
  trofeu,
  conquistadoEm,
  onFechar,
}: {
  trofeu: Trofeu | null;
  conquistadoEm?: string | null;
  onFechar: () => void;
}) {
  useEffect(() => {
    if (!trofeu) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", tecla);
      document.body.style.overflow = antes;
    };
  }, [trofeu, onFechar]);

  if (!trofeu) return null; // só abre por toque, então já é no navegador
  const ganho = !!conquistadoEm;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={trofeu.nome}>
      <div className="absolute inset-0 bg-ink/70 backdrop-blur-sm animate-fade-in" onClick={onFechar} />
      <div className="relative w-full sm:max-w-md overflow-hidden rounded-t-3xl sm:rounded-3xl bg-ink text-white animate-fade-up pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar"
          className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="trofeu-palco relative aspect-square w-full">
          {ganho ? (
            <Trofeu3D id={trofeu.id} nome={trofeu.nome} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={iconeBloqueado(trofeu.id)} alt={trofeu.nome} className="absolute inset-0 m-auto h-[70%] w-auto object-contain opacity-70" />
          )}
        </div>

        <div className="px-6 pb-7 pt-1 text-center">
          <h3 className="text-xl font-bold">{trofeu.nome}</h3>
          <p className="mt-1 text-sm text-white/60">{trofeu.acabamento}</p>
          <p className={`mt-4 text-sm ${ganho ? "text-primary" : "text-white/70"}`}>
            {ganho ? `Conquistado em ${dataBR(conquistadoEm!)}` : regra(trofeu)}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
