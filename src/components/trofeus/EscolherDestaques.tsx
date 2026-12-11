"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { MAX_DESTAQUES, TROFEUS, destaquesDoPerfil, icone } from "@/lib/trofeus";
import { destacarTrofeus } from "@/app/(app)/app/prestador/trofeus.actions";

/**
 * "Destaque no perfil" (Fixly 16, item 2): os 2 troféus do card "Ver
 * premiações do perfil". Toque marca/desmarca; com 2 marcados, um terceiro
 * toque troca o mais antigo. Salva na hora.
 */
export function EscolherDestaques({ ganhos }: { ganhos: { trofeu_id: string; destaque?: boolean | null }[] }) {
  const lista = TROFEUS.filter((t) => ganhos.some((g) => g.trofeu_id === t.id));
  const [sel, setSel] = useState<string[]>(() => destaquesDoPerfil(ganhos).map((g) => g.trofeu_id));
  const [erro, setErro] = useState("");
  const [pend, start] = useTransition();
  if (lista.length < 2) return null; // com 0 ou 1 troféu não há o que escolher

  const alternar = (id: string) => {
    const novo = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id].slice(-MAX_DESTAQUES);
    setSel(novo);
    setErro("");
    start(async () => {
      const r = await destacarTrofeus(novo);
      if ("erro" in r) setErro(r.erro);
    });
  };

  return (
    <section className="rounded-2xl border border-black/5 bg-white p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold text-ink">Destaque no perfil</h2>
        <span className="shrink-0 text-xs text-gray-light tabular-nums">
          {pend ? "Salvando…" : `${sel.length} de ${MAX_DESTAQUES}`}
        </span>
      </div>
      <p className="mt-1 text-sm text-gray">Os escolhidos aparecem no seu perfil público.</p>
      <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {lista.map((t) => {
          const on = sel.includes(t.id);
          return (
            <li key={t.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => alternar(t.id)}
                className={`relative flex w-full flex-col items-center rounded-xl border p-2 transition ${
                  on ? "border-primary bg-primary/10" : "border-black/10 hover:border-black/20"
                }`}
              >
                {on && (
                  <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-ink">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={icone(t.id)} alt="" className="h-14 w-auto object-contain" />
                <span className="mt-1 line-clamp-2 text-center text-[11px] font-medium leading-tight text-ink">{t.nome}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {erro && <p className="mt-3 text-sm text-danger">{erro}</p>}
    </section>
  );
}
