"use client";

import { useState } from "react";
import { TROFEUS, icone, type Trofeu } from "@/lib/trofeus";
import { DetalheTrofeu } from "./DetalheTrofeu";

/**
 * Troféus no perfil público: é onde viram prova de experiência para o
 * cliente. Só os ganhos — a fileira some se ainda não houver nenhum.
 */
export function EstantePublica({ ganhos }: { ganhos: { trofeu_id: string; conquistado_em: string }[] }) {
  const quando = new Map(ganhos.map((g) => [g.trofeu_id, g.conquistado_em]));
  const lista = TROFEUS.filter((t) => quando.has(t.id));
  const [aberto, setAberto] = useState<Trofeu | null>(null);
  const fechar = () => setAberto(null);
  if (lista.length === 0) return null;

  return (
    <div className="trofeu-vitrine overflow-hidden rounded-2xl bg-ink px-4 pb-3 pt-4 text-white">
      <h2 className="text-sm font-semibold">Troféus</h2>
      <ul className="-mx-1 mt-2 flex gap-1 overflow-x-auto pb-1">
        {lista.map((t) => (
          <li key={t.id} className="w-[84px] shrink-0">
            <button
              type="button"
              onClick={() => setAberto(t)}
              className="flex w-full flex-col items-center rounded-xl px-1 py-1 outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="trofeu-nicho trofeu-nicho-aceso relative flex h-16 w-16 items-end justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={icone(t.id)} alt="" className="relative z-[1] h-full w-auto object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,0.45)]" />
              </span>
              <span className="mt-1.5 line-clamp-2 text-center text-[11px] font-medium leading-tight text-white/85">{t.nome}</span>
            </button>
          </li>
        ))}
      </ul>
      <DetalheTrofeu trofeu={aberto} conquistadoEm={aberto ? quando.get(aberto.id) ?? null : null} onFechar={fechar} />
    </div>
  );
}
