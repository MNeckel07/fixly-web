"use client";

import { useState, useTransition } from "react";
import { Check, Trophy } from "lucide-react";
import { MAX_DESTAQUES, TROFEUS, destaquesDoPerfil, icone } from "@/lib/trofeus";
import { destacarTrofeus } from "@/app/(app)/app/prestador/trofeus.actions";

/**
 * "Destaque no perfil" (Fixly 16, item 2): os 2 troféus do card "Ver
 * premiações do perfil". Toque marca/desmarca; com 2 marcados, um terceiro
 * toque troca o mais antigo. Salva na hora.
 *
 * A seção aparece SEMPRE (Fixly 16 – Pendências): antes ela sumia com menos de
 * 2 troféus, e quem abria Conquistas não achava onde escolher. Com até 2
 * troféus todos já estão no perfil, então não há o que marcar.
 */
export function EscolherDestaques({ ganhos }: { ganhos: { trofeu_id: string; destaque?: boolean | null }[] }) {
  const lista = TROFEUS.filter((t) => ganhos.some((g) => g.trofeu_id === t.id));
  const [sel, setSel] = useState<string[]>(() => destaquesDoPerfil(ganhos).map((g) => g.trofeu_id));
  const [erro, setErro] = useState("");
  const [pend, start] = useTransition();
  const podeEscolher = lista.length > MAX_DESTAQUES;
  const vagas = Math.max(0, MAX_DESTAQUES - lista.length);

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
      <p className="mt-1 text-sm text-gray">
        {lista.length === 0 ? "Seu primeiro troféu aparece aqui e no seu perfil público." : podeEscolher ? "Escolha 2 para o seu perfil público." : "No seu perfil público."}
      </p>
      <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {lista.map((t) => {
          const on = sel.includes(t.id);
          return (
            <li key={t.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={!podeEscolher}
                onClick={() => alternar(t.id)}
                className={`relative flex h-full w-full flex-col items-center rounded-xl border p-2 transition ${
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
        {Array.from({ length: vagas }, (_, i) => (
          <li key={`vaga-${i}`} aria-hidden className="flex min-h-[6.5rem] items-center justify-center rounded-xl border border-dashed border-black/15">
            <Trophy className="h-6 w-6 text-black/15" />
          </li>
        ))}
      </ul>
      {erro && <p className="mt-3 text-sm text-danger">{erro}</p>}
    </section>
  );
}
