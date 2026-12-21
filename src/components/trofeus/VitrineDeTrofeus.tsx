"use client";

import { useState } from "react";
import { SERIES, TROFEUS, icone, iconeBloqueado, proximo, type SerieTrofeu, type Trofeu } from "@/lib/trofeus";
import { DetalheTrofeu } from "./DetalheTrofeu";

const legendaMarco = (t: Trofeu) =>
  t.serie === "servicos" ? `${t.marco} serviços` : t.marco === 1 ? "1 ano" : `${t.marco} anos`;

/**
 * "Minhas conquistas": as duas séries numa vitrine escura, cada peça em cima
 * de uma prateleira iluminada. Ganho = colorido e com luz; o que falta = cinza.
 */
export function VitrineDeTrofeus({
  ganhos,
  servicos,
  anos,
  children,
}: {
  ganhos: { trofeu_id: string; conquistado_em: string }[];
  servicos: number;
  anos: number;
  /** entra entre o progresso e as prateleiras (o "Destaque no perfil") */
  children?: React.ReactNode;
}) {
  const quando = new Map(ganhos.map((g) => [g.trofeu_id, g.conquistado_em]));
  const ganhosSet = new Set(quando.keys());
  const [aberto, setAberto] = useState<Trofeu | null>(null);
  const fechar = () => setAberto(null);

  const valor: Record<SerieTrofeu, number> = { servicos, tempo: anos };

  return (
    <div className="space-y-6">
      {/* próximo de cada série */}
      <div className="grid gap-3 sm:grid-cols-2">
        {SERIES.map((s) => {
          const p = proximo(s.id, ganhosSet, valor[s.id]);
          if (!p) {
            return (
              <div key={s.id} className="rounded-2xl border border-black/5 bg-white p-4">
                <p className="text-sm text-gray">{s.nome}</p>
                <p className="mt-1 font-semibold text-ink">Série completa</p>
              </div>
            );
          }
          return (
            <div key={s.id} className="flex items-center gap-4 rounded-2xl border border-black/5 bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={iconeBloqueado(p.trofeu.id)} alt="" className="h-14 w-14 shrink-0 object-contain" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-gray">Próximo: <span className="font-semibold text-ink">{p.trofeu.nome}</span></p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/[0.06]" role="progressbar" aria-valuemin={0} aria-valuemax={p.trofeu.marco} aria-valuenow={p.valor}>
                  <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.max(p.pct * 100, 2)}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-gray tabular-nums">
                  {`${p.valor} de ${p.trofeu.marco} ${s.id === "servicos" ? "serviços" : p.trofeu.marco === 1 ? "ano" : "anos"}`}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {children}

      {/* a vitrine */}
      {SERIES.map((s) => {
        const lista = TROFEUS.filter((t) => t.serie === s.id);
        const quantos = lista.filter((t) => ganhosSet.has(t.id)).length;
        return (
          <section key={s.id} className="trofeu-vitrine overflow-hidden rounded-3xl bg-ink text-white">
            <div className="flex items-baseline justify-between px-5 pt-5">
              <h2 className="font-semibold">{s.nome}</h2>
              <span className="text-sm text-white/50 tabular-nums">{quantos} de {lista.length}</span>
            </div>
            <ul className={`grid gap-y-2 px-2 pb-4 pt-3 ${lista.length > 3 ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-3"}`}>
              {lista.map((t) => {
                const ganho = ganhosSet.has(t.id);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setAberto(t)}
                      className="group flex w-full flex-col items-center rounded-2xl px-1 pb-2 pt-1 outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className={`trofeu-nicho relative flex aspect-square w-full items-end justify-center ${ganho ? "trofeu-nicho-aceso" : ""}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ganho ? icone(t.id) : iconeBloqueado(t.id)}
                          alt=""
                          className={`relative z-[1] h-[92%] w-auto object-contain transition-transform duration-300 group-active:scale-95 ${ganho ? "drop-shadow-[0_10px_14px_rgba(0,0,0,0.45)]" : "opacity-60"}`}
                        />
                      </span>
                      <span className={`mt-2 text-center text-[13px] font-semibold leading-tight ${ganho ? "text-white" : "text-white/45"}`}>{t.nome}</span>
                      <span className={`mt-0.5 text-[11px] tabular-nums ${ganho ? "text-primary" : "text-white/35"}`}>{legendaMarco(t)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <DetalheTrofeu trofeu={aberto} conquistadoEm={aberto ? quando.get(aberto.id) ?? null : null} onFechar={fechar} />
    </div>
  );
}
