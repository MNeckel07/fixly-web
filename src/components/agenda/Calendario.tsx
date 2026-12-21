"use client";

import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Ban, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { brl } from "@/lib/pricing";
import { COR_STATUS, horaCurta, partesBR, somaDias, type StatusAgenda } from "@/lib/agenda";
import { intervaloDe, ladoALado } from "@/lib/agendaConflito";
import { AgendaCard } from "./AgendaCard";

export type EventoCalendario = {
  id: string;
  titulo: string;
  status: StatusAgenda;
  valor: number | null;
  servicoHref: string;
  dias: { inicio: string; duracaoMin: number }[];
};

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
const HORA_INI = 6;
const HORA_FIM = 22;
const PX_HORA = 44;
/** Largura mínima de um serviço na Semana — abaixo disso o nome não dá para ler. */
const PX_FAIXA = 74;

/** Dia da semana (0 = domingo) de um "YYYY-MM-DD", sem depender do fuso do aparelho. */
const diaSemana = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay();

/**
 * ABA CALENDÁRIO (Fixly Calendar, pág. 2–3) — "no estilo do Google Agenda".
 *
 *  • Mês: bolinha nos dias com serviço; serviço de vários dias vira BARRA
 *    ligando os dias. Tocar no dia abre a lista embaixo, sem trocar de tela.
 *  • Semana: grade de horários com um bloco por serviço; arrastar para o lado
 *    muda de semana.
 *  • Valor previsto: soma dos CONFIRMADOS no período exibido (cada serviço
 *    conta uma vez, mesmo com vários dias).
 *  • Segurar o dedo num dia vazio (ou o botão na lista do dia): marcar como
 *    indisponível — só o profissional.
 *
 * Tudo no fuso de Brasília (`partesBR`), não no do aparelho.
 */
export function Calendario({
  eventos,
  indisponiveis,
  currentUserId,
  podeBloquear,
}: {
  eventos: EventoCalendario[];
  indisponiveis: string[];
  currentUserId: string;
  podeBloquear: boolean;
}) {
  const router = useRouter();
  const hoje = partesBR(new Date()).ymd;
  const [visao, setVisao] = useState<"mes" | "semana">("mes");
  const [ref, setRef] = useState(hoje); // um dia dentro do período exibido
  const [selecionado, setSelecionado] = useState<string | null>(hoje);
  const [aberto, setAberto] = useState<EventoCalendario | null>(null);
  const [bloqueados, setBloqueados] = useState(() => new Set(indisponiveis));
  const [erro, setErro] = useState("");

  // dia -> eventos daquele dia (com o horário de cada um)
  const porDia = useMemo(() => {
    const m = new Map<string, { ev: EventoCalendario; inicio: string; duracaoMin: number }[]>();
    for (const ev of eventos) {
      for (const d of ev.dias) {
        const ymd = partesBR(d.inicio).ymd;
        const l = m.get(ymd) ?? [];
        l.push({ ev, inicio: d.inicio, duracaoMin: d.duracaoMin });
        m.set(ymd, l);
      }
    }
    for (const l of m.values()) l.sort((a, b) => a.inicio.localeCompare(b.inicio));
    return m;
  }, [eventos]);

  const diasDoEvento = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const ev of eventos) m.set(ev.id, new Set(ev.dias.map((d) => partesBR(d.inicio).ymd)));
    return m;
  }, [eventos]);

  // serviços no mesmo horário ficam lado a lado (Fixly 16 – Pendências, item 2)
  const faixasDoDia = useMemo(() => {
    const m = new Map<string, ReturnType<typeof ladoALado>>();
    for (const [ymd, l] of porDia) m.set(ymd, ladoALado(l.map((x) => intervaloDe(x.inicio, x.duracaoMin))));
    return m;
  }, [porDia]);

  // período exibido
  const [ano, mes] = ref.split("-").map(Number);
  const inicioMes = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const fimMes = `${ano}-${String(mes).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}`;
  const inicioSemana = somaDias(ref, -diaSemana(ref));
  const semana = Array.from({ length: 7 }, (_, i) => somaDias(inicioSemana, i));
  // o dia com serviços lado a lado ALARGA (a grade já rola para o lado)
  const paralelos = semana.map((ymd) => Math.max(1, ...(faixasDoDia.get(ymd) ?? []).map((f) => f.colunas)));
  const gradeSemana = `40px ${paralelos.map((n) => `minmax(${n * PX_FAIXA}px, ${n}fr)`).join(" ")}`;
  const [de, ate] = visao === "mes" ? [inicioMes, fimMes] : [semana[0], semana[6]];

  const previsto = eventos
    .filter((e) => e.status === "confirmado" && e.dias.some((d) => {
      const y = partesBR(d.inicio).ymd;
      return y >= de && y <= ate;
    }))
    .reduce((s, e) => s + (e.valor ?? 0), 0);

  function navegar(dir: -1 | 1) {
    if (visao === "semana") return setRef(somaDias(ref, dir * 7));
    const d = new Date(Date.UTC(ano, mes - 1 + dir, 1));
    setRef(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`);
  }

  async function alternarBloqueio(ymd: string) {
    setErro("");
    const supabase = createClient();
    const bloq = bloqueados.has(ymd);
    const { error } = bloq
      ? await supabase.from("agenda_indisponivel").delete().eq("provider_id", currentUserId).eq("dia", ymd)
      : await supabase.from("agenda_indisponivel").insert({ provider_id: currentUserId, dia: ymd });
    if (error) return setErro("Não foi possível alterar o dia.");
    setBloqueados((s) => {
      const n = new Set(s);
      if (bloq) n.delete(ymd);
      else n.add(ymd);
      return n;
    });
    router.refresh();
  }

  // segurar o dedo (ou o mouse) num dia: seleciona e abre a opção de bloquear
  const pressao = useRef<ReturnType<typeof setTimeout> | null>(null);
  const segurou = useRef(false);
  const aoPressionar = (ymd: string) => {
    segurou.current = false;
    if (!podeBloquear) return;
    pressao.current = setTimeout(() => {
      segurou.current = true;
      setSelecionado(ymd);
      if (!(porDia.get(ymd)?.length) && ymd >= hoje) alternarBloqueio(ymd);
    }, 550);
  };
  const aoSoltar = () => {
    if (pressao.current) clearTimeout(pressao.current);
  };

  // arrastar para o lado muda de período
  const toque = useRef<{ x: number; rolagem: number } | null>(null);
  const rolagemSemana = useRef<HTMLDivElement>(null);

  const listaDoDia = selecionado ? porDia.get(selecionado) ?? [] : [];

  return (
    <div>
      {/* topo */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex items-center gap-1">
          <button onClick={() => navegar(-1)} aria-label="Anterior" className="h-9 w-9 rounded-lg hover:bg-black/[0.04] flex items-center justify-center">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <p className="font-semibold text-ink min-w-[9.5rem] text-center">
            {visao === "mes"
              ? `${MESES[mes - 1]} ${ano}`
              : `${semana[0].slice(8)}/${semana[0].slice(5, 7)} – ${semana[6].slice(8)}/${semana[6].slice(5, 7)}`}
          </p>
          <button onClick={() => navegar(1)} aria-label="Próximo" className="h-9 w-9 rounded-lg hover:bg-black/[0.04] flex items-center justify-center">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-black/10 p-0.5 text-sm">
            {(["mes", "semana"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setVisao(v)}
                className={`h-8 px-3 rounded-md font-medium ${visao === v ? "bg-ink text-white" : "text-ink"}`}
              >
                {v === "mes" ? "Mês" : "Semana"}
              </button>
            ))}
          </div>
          {/*
            Fixly 16, item 11: "o Hoje não funciona". Funcionava — mas quem já
            está no período de hoje clicava e nada mudava na tela. Agora ele
            fica apagado quando já se está em hoje, e ao voltar rola até o dia.
          */}
          <button
            onClick={() => {
              setRef(hoje);
              setSelecionado(hoje);
              requestAnimationFrame(() =>
                document.querySelector(`[data-dia="${hoje}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" }),
              );
            }}
            disabled={hoje >= de && hoje <= ate && selecionado === hoje}
            aria-label="Voltar para hoje"
            className="h-9 px-3 rounded-lg border border-black/10 text-sm font-medium transition hover:bg-black/[0.04] disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Hoje
          </button>
        </div>
      </div>

      <p className="text-sm text-gray mb-3">
        <b className="text-ink">{brl(previsto)}</b> previstos {visao === "mes" ? "no mês" : "na semana"}
      </p>

      <div
        onTouchStart={(e) => (toque.current = { x: e.touches[0].clientX, rolagem: rolagemSemana.current?.scrollLeft ?? 0 })}
        onTouchEnd={(e) => {
          if (toque.current == null) return;
          const dx = e.changedTouches[0].clientX - toque.current.x;
          // o dedo estava rolando a grade, não trocando de semana
          const rolou = Math.abs((rolagemSemana.current?.scrollLeft ?? 0) - toque.current.rolagem) > 4;
          toque.current = null;
          if (rolou) return;
          if (Math.abs(dx) > 60) navegar(dx < 0 ? 1 : -1);
        }}
        className="bg-white rounded-2xl border border-black/5 overflow-hidden select-none"
      >
        {visao === "mes" ? (
          <>
            <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-gray-light py-2 border-b border-black/5">
              {SEMANA.map((s, i) => (
                <span key={i}>{s}</span>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: diaSemana(inicioMes) }, (_, i) => (
                <span key={`v${i}`} className="h-16 border-b border-r border-black/[0.04]" />
              ))}
              {Array.from({ length: ultimoDia }, (_, i) => {
                const ymd = somaDias(inicioMes, i);
                const lista = porDia.get(ymd) ?? [];
                const bloq = bloqueados.has(ymd);
                const sel = selecionado === ymd;
                const col = diaSemana(ymd);
                // um traço por serviço (máx. 3); multi-dia liga com o vizinho
                const vistos = new Set<string>();
                const marcas = lista.filter((x) => (vistos.has(x.ev.id) ? false : (vistos.add(x.ev.id), true))).slice(0, 3);
                return (
                  <button
                    key={ymd}
                    data-dia={ymd}
                    onClick={() => !segurou.current && setSelecionado(ymd)}
                    onPointerDown={() => aoPressionar(ymd)}
                    onPointerUp={aoSoltar}
                    onPointerLeave={aoSoltar}
                    onContextMenu={(e) => podeBloquear && e.preventDefault()}
                    className={`relative h-16 border-b border-r border-black/[0.04] text-left px-1 pt-1 transition ${
                      sel ? "bg-primary/10" : bloq ? "bg-black/[0.04]" : "hover:bg-black/[0.02]"
                    }`}
                    aria-label={`${ymd.slice(8)}/${ymd.slice(5, 7)}${lista.length ? `, ${lista.length} serviço(s)` : ""}${bloq ? ", indisponível" : ""}`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                        ymd === hoje ? "bg-ink text-white font-semibold" : bloq ? "text-gray-light line-through" : "text-ink"
                      }`}
                    >
                      {Number(ymd.slice(8))}
                    </span>
                    {bloq && <Ban className="absolute top-1.5 right-1 h-3 w-3 text-gray-light" />}
                    <span className="absolute left-0 right-0 bottom-1.5 space-y-0.5">
                      {marcas.map(({ ev }) => {
                        const dias = diasDoEvento.get(ev.id)!;
                        const cor = COR_STATUS[ev.status].ponto;
                        if (dias.size <= 1) {
                          return <span key={ev.id} className={`block mx-auto h-1.5 w-1.5 rounded-full ${cor}`} />;
                        }
                        const antes = dias.has(somaDias(ymd, -1)) && col !== 0;
                        const depois = dias.has(somaDias(ymd, 1)) && col !== 6;
                        return (
                          <span
                            key={ev.id}
                            className={`block h-1.5 ${cor} ${antes ? "" : "ml-1 rounded-l-full"} ${depois ? "" : "mr-1 rounded-r-full"}`}
                          />
                        );
                      })}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div ref={rolagemSemana} className="overflow-x-auto">
            <div className="min-w-max">
              <div className="grid border-b border-black/5 text-center text-[11px] py-1.5" style={{ gridTemplateColumns: gradeSemana }}>
                <span />
                {semana.map((ymd) => (
                  <button key={ymd} data-dia={ymd} onClick={() => setSelecionado(ymd)} className={`font-semibold ${ymd === hoje ? "text-primary-dark" : "text-gray"}`}>
                    {SEMANA[diaSemana(ymd)]} {Number(ymd.slice(8))}
                    {bloqueados.has(ymd) && <Ban className="inline h-3 w-3 ml-0.5 text-gray-light" />}
                  </button>
                ))}
              </div>
              <div className="relative grid" style={{ gridTemplateColumns: gradeSemana, height: (HORA_FIM - HORA_INI) * PX_HORA }}>
                <div>
                  {Array.from({ length: HORA_FIM - HORA_INI }, (_, i) => (
                    <span key={i} className="block text-[10px] text-gray-light text-right pr-1.5" style={{ height: PX_HORA }}>
                      {HORA_INI + i}h
                    </span>
                  ))}
                </div>
                {semana.map((ymd) => (
                  <div
                    key={ymd}
                    data-dia={ymd}
                    className={`relative border-l border-black/[0.05] ${bloqueados.has(ymd) ? "bg-black/[0.04]" : ""}`}
                    style={{
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${PX_HORA - 1}px, rgba(0,0,0,0.05) ${PX_HORA - 1}px, rgba(0,0,0,0.05) ${PX_HORA}px)`,
                    }}
                  >
                    {(porDia.get(ymd) ?? []).map(({ ev, inicio, duracaoMin }, i) => {
                      const { coluna, colunas } = faixasDoDia.get(ymd)![i];
                      const p = partesBR(inicio);
                      const topo = Math.max(0, (p.h + p.m / 60 - HORA_INI) * PX_HORA);
                      const alt = Math.max(22, (duracaoMin / 60) * PX_HORA);
                      const cor = COR_STATUS[ev.status];
                      return (
                        <button
                          key={`${ev.id}-${inicio}`}
                          onClick={() => setAberto(ev)}
                          className={`absolute flex flex-col items-start justify-start break-words rounded-md px-1 py-0.5 text-left text-[10.5px] leading-tight overflow-hidden ${cor.fundo} ${cor.texto}`}
                          style={{
                            top: topo,
                            height: alt,
                            left: `calc(${(coluna * 100) / colunas}% + 2px)`,
                            width: `calc(${100 / colunas}% - 4px)`,
                          }}
                        >
                          <b className="block">{horaCurta(inicio)}</b>
                          <span className="max-w-full">{ev.titulo}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* legenda */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-gray">
        {(["confirmado", "aguardando", "concluido"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${COR_STATUS[s].ponto}`} /> {COR_STATUS[s].rotulo.split(" o ")[0]}
          </span>
        ))}
      </div>

      {erro && <p className="text-sm text-danger mt-2">{erro}</p>}

      {/* lista do dia, embaixo do calendário */}
      {selecionado && (
        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <p className="font-semibold text-ink">
              {selecionado.slice(8)}/{selecionado.slice(5, 7)}
            </p>
            {podeBloquear && selecionado >= hoje && listaDoDia.length === 0 && (
              <button onClick={() => alternarBloqueio(selecionado)} className="inline-flex items-center gap-1.5 text-sm text-ink">
                <Ban className="h-4 w-4" /> {bloqueados.has(selecionado) ? "Liberar o dia" : "Marcar como indisponível"}
              </button>
            )}
          </div>
          {listaDoDia.length === 0 ? (
            <p className="text-sm text-gray-light bg-white rounded-xl border border-black/5 px-4 py-5 text-center">
              {bloqueados.has(selecionado) ? "Dia marcado como indisponível." : "Nenhum serviço neste dia."}
            </p>
          ) : (
            <div className="space-y-2">
              {listaDoDia.map(({ ev, inicio }) => {
                const cor = COR_STATUS[ev.status];
                return (
                  <button
                    key={`${ev.id}-${inicio}`}
                    onClick={() => setAberto(ev)}
                    className="w-full flex items-center gap-3 bg-white rounded-xl border border-black/5 px-4 py-3 text-left hover:bg-black/[0.02]"
                  >
                    <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${cor.ponto}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block font-medium truncate ${ev.status === "cancelado" ? "line-through text-gray" : "text-ink"}`}>
                        {ev.titulo}
                      </span>
                      <span className="block text-xs text-gray-light">
                        {horaCurta(inicio)} · {cor.rotulo}
                      </span>
                    </span>
                    {ev.valor != null && <span className="text-sm font-semibold text-ink shrink-0">{brl(ev.valor)}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {aberto &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={() => setAberto(null)}>
            <div className="w-full sm:max-w-sm max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-end mb-2 px-3 sm:px-0">
                <button onClick={() => setAberto(null)} aria-label="Fechar" className="h-9 w-9 rounded-full bg-white flex items-center justify-center">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <AgendaCard agendamentoId={aberto.id} currentUserId={currentUserId} contexto="calendario" servicoHref={aberto.servicoHref} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
