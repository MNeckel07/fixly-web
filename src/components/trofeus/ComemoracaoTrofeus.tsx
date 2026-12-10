"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { imagemGrande, mensagemConquista, trofeuPorId } from "@/lib/trofeus";
import { marcarTrofeusVistos } from "@/app/(app)/app/prestador/trofeus.actions";

/**
 * "Novo troféu!" — aparece no próximo acesso depois da conquista (inclusive
 * os da contagem retroativa do lançamento), um troféu por vez.
 *
 * Só marca como visto quando ele fecha: se o app for fechado no meio, a
 * comemoração volta na próxima vez em vez de se perder.
 */
export function ComemoracaoTrofeus({ ids }: { ids: string[] }) {
  const lista = ids.map(trofeuPorId).filter((t): t is NonNullable<typeof t> => !!t);
  const [i, setI] = useState(0);
  const [aberta, setAberta] = useState(lista.length > 0);
  // portal só no navegador (no servidor não há document.body)
  const montado = useSyncExternalStore(() => () => {}, () => true, () => false);

  const encerrar = () => {
    setAberta(false);
    void marcarTrofeusVistos();
  };

  useEffect(() => {
    if (!aberta) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = antes; };
  }, [aberta]);

  if (!montado || !aberta || lista.length === 0) return null;
  const t = lista[i];
  const ultimo = i === lista.length - 1;
  const { titulo, texto } = mensagemConquista(t);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-ink text-white" role="dialog" aria-modal="true" aria-labelledby="trofeu-titulo">
      <div className="flex flex-1 flex-col items-center justify-center px-6 pt-[calc(2rem+env(safe-area-inset-top))]">
        <div key={t.id} className="trofeu-chega relative flex h-[min(46vh,380px)] w-full max-w-xs items-end justify-center">
          <span className="trofeu-aura" aria-hidden />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imagemGrande(t.id)} alt={t.nome} className="relative z-[1] h-full w-auto object-contain drop-shadow-[0_24px_30px_rgba(0,0,0,0.55)]" />
        </div>
        <h2 id="trofeu-titulo" className="mt-8 max-w-sm text-center text-2xl font-bold leading-tight">{titulo}</h2>
        <p className="mt-3 max-w-sm text-center text-white/70 leading-relaxed">{texto}</p>
      </div>

      <div className="mx-auto flex w-full max-w-sm flex-col gap-2 px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {lista.length > 1 && (
          <p className="mb-1 text-center text-xs text-white/40 tabular-nums">{i + 1} de {lista.length}</p>
        )}
        {ultimo ? (
          <>
            <Link
              href="/app/prestador/conquistas"
              onClick={encerrar}
              className="flex h-12 items-center justify-center rounded-xl bg-primary font-semibold text-ink transition hover:bg-primary-dark"
            >
              Ver minhas conquistas
            </Link>
            <button type="button" onClick={encerrar} className="h-12 rounded-xl font-semibold text-white/80 transition hover:bg-white/10">
              Fechar
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setI(i + 1)}
            className="h-12 rounded-xl bg-primary font-semibold text-ink transition hover:bg-primary-dark"
          >
            Próximo troféu
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
