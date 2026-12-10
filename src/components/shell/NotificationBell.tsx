"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/**
 * O SININHO — Fixly 15, pág. 6: "tem que ter as notificações que aparecem no
 * vermelhinho de tudo que atualizou; pedi pra mandar mensagem pro cara sem
 * aceitar a proposta e não chegou notificação pro aplicativo".
 *
 * Lê `notificacoes` (migração 0045; RLS: só as minhas) e escuta INSERT em
 * tempo real. Mensagem de chat NÃO entra aqui — ela já tem o contador próprio
 * no item "Trabalho"/"Meus Serviços"; repetir viraria ruído.
 *
 * Como o `UnreadNavBadge`: canal com nome único por instância (`useId`) e tudo
 * em try/catch — este componente está em TODAS as telas logadas.
 */
type Item = {
  id: string;
  tipo: string;
  titulo: string;
  corpo: string | null;
  link: string | null;
  urgente: boolean;
  lida_em: string | null;
  created_at: string;
};

function quando(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

export function NotificationBell({ currentUserId }: { currentUserId: string }) {
  const supabase = useRef(createClient()).current;
  const instancia = useId();
  const [itens, setItens] = useState<Item[]>([]);
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement | null>(null);

  const carregar = useCallback(async () => {
    try {
      const { data } = await supabase
        .from("notificacoes")
        .select("id, tipo, titulo, corpo, link, urgente, lida_em, created_at")
        .order("created_at", { ascending: false })
        .limit(30);
      setItens((data as Item[] | null) ?? []);
    } catch {
      /* sininho é enfeite: se falhar, fica como está */
    }
  }, [supabase]);

  useEffect(() => {
    carregar();
    let canal: ReturnType<typeof supabase.channel> | null = null;
    try {
      canal = supabase
        .channel(`notificacoes:${instancia}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notificacoes", filter: `user_id=eq.${currentUserId}` },
          carregar,
        )
        .subscribe();
    } catch (e) {
      console.error("[NotificationBell] realtime indisponível:", e);
    }
    return () => {
      try {
        if (canal) supabase.removeChannel(canal);
      } catch {
        /* nada */
      }
    };
  }, [carregar, currentUserId, instancia, supabase]);

  // fecha ao clicar fora / Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  const naoLidas = itens.filter((i) => !i.lida_em);

  async function marcar(ids: string[]) {
    if (ids.length === 0) return;
    const agora = new Date().toISOString();
    setItens((l) => l.map((i) => (ids.includes(i.id) ? { ...i, lida_em: agora } : i)));
    try {
      await supabase.from("notificacoes").update({ lida_em: agora }).in("id", ids);
    } catch {
      /* fica lida na tela; o banco tenta de novo na próxima */
    }
  }

  return (
    <div className="relative" ref={caixa}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-label={naoLidas.length ? `Notificações: ${naoLidas.length} novas` : "Notificações"}
        aria-expanded={aberto}
        className="relative grid place-items-center h-9 w-9 rounded-lg text-gray hover:bg-black/[0.04] transition"
      >
        <Bell className="h-5 w-5" strokeWidth={1.75} />
        {naoLidas.length > 0 && (
          <span
            className={`absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-bold ${
              naoLidas.some((i) => i.urgente) ? "bg-danger animate-pulse" : "bg-danger"
            }`}
          >
            {naoLidas.length > 9 ? "9+" : naoLidas.length}
          </span>
        )}
      </button>

      {aberto && (
        <div
          role="dialog"
          aria-label="Notificações"
          className="fixed sm:absolute inset-x-3 sm:inset-x-auto top-[calc(4rem+env(safe-area-inset-top))] sm:top-11 sm:right-0 sm:w-[380px] max-h-[70vh] overflow-y-auto bg-white rounded-2xl border border-black/5 shadow-xl z-50"
        >
          <div className="sticky top-0 bg-white flex items-center justify-between px-4 py-3 border-b border-black/5">
            <p className="font-semibold text-ink">Notificações</p>
            <div className="flex items-center gap-1">
              {naoLidas.length > 0 && (
                <button
                  type="button"
                  onClick={() => marcar(naoLidas.map((i) => i.id))}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary-dark hover:underline px-2 py-1"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Marcar todas como lidas
                </button>
              )}
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="p-1 rounded-lg hover:bg-black/[0.04] sm:hidden">
                <X className="h-4 w-4 text-gray" />
              </button>
            </div>
          </div>
          {itens.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-gray-light">Nada por aqui ainda.</p>
          ) : (
            <ul className="divide-y divide-black/5">
              {itens.map((i) => {
                const conteudo = (
                  <div className={`flex gap-3 px-4 py-3 ${i.lida_em ? "" : i.urgente ? "bg-danger/[0.06]" : "bg-primary/[0.06]"}`}>
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        i.lida_em ? "bg-transparent" : i.urgente ? "bg-danger" : "bg-primary"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm leading-snug ${i.urgente ? "text-danger font-semibold" : "text-ink font-medium"}`}>{i.titulo}</p>
                      {i.corpo && <p className="text-xs text-gray mt-0.5 leading-snug">{i.corpo}</p>}
                      <p className="text-[11px] text-gray-light mt-1">{quando(i.created_at)}</p>
                    </div>
                  </div>
                );
                return (
                  <li key={i.id}>
                    {i.link ? (
                      <Link
                        href={i.link}
                        onClick={() => {
                          marcar(i.lida_em ? [] : [i.id]);
                          setAberto(false);
                        }}
                        className="block hover:bg-black/[0.02]"
                      >
                        {conteudo}
                      </Link>
                    ) : (
                      <button type="button" onClick={() => marcar(i.lida_em ? [] : [i.id])} className="block w-full text-left hover:bg-black/[0.02]">
                        {conteudo}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
