"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, MapPin, Pencil, Plus, X, Bell, Ban } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { brl } from "@/lib/pricing";
import {
  DURACOES,
  LEMBRETE_OPCOES,
  LEMBRETES_PADRAO,
  faixaHorario,
  rotuloDuracao,
  isoDeBR,
  partesBR,
  somaDias,
  tituloSugerido,
} from "@/lib/agenda";
import { choqueCom, intervaloDe, type Intervalo } from "@/lib/agendaConflito";
import { horariosOcupados, proporDatas, salvarLembretes } from "@/app/(app)/app/agenda.actions";
import { notifyNewMessage } from "@/app/(app)/app/notify.actions";
import { dadosDoPedido, type DadosDoPedido } from "./dadosDoPedido";

type Linha = { ymd: string; hm: string; dur: number };

/**
 * "MARCAR DATA" — o card que uma ponta monta e manda para a outra (Fixly
 * Calendar, pág. 1–2; desde o Fixly 15 o CLIENTE também propõe — e "Outra
 * data" abre esta mesma tela, com dias e duração, em vez de só um texto). Regra do PDF: "quanto mais informação o app preencher sozinho,
 * melhor. O usuário só deve precisar escolher a data e o horário." Título,
 * endereço e valor chegam preenchidos; o título dá para editar no lápis.
 *
 * Também serve para REAGENDAR: recebe os dias atuais em `inicial`.
 */
export function AgendaComposer({
  requestId,
  conversationId,
  currentUserId,
  providerId,
  onClose,
  onSent,
  inicial,
  rotuloEnvio,
}: {
  requestId: string;
  /** null = o cliente marca direto do card da proposta; a conversa nasce no servidor */
  conversationId: string | null;
  currentUserId: string;
  /** o profissional da conversa — padrão: quem está usando (o próprio profissional) */
  providerId?: string;
  onClose: () => void;
  onSent?: () => void;
  inicial?: { titulo: string; dias: { inicio: string; duracaoMin: number }[] };
  /** texto do botão; padrão depende de quem manda */
  rotuloEnvio?: string;
}) {
  const prestadorId = providerId ?? currentUserId;
  const souPrestador = prestadorId === currentUserId;
  const supabase = useState(() => createClient())[0];
  const [pedido, setPedido] = useState<DadosDoPedido | null>(null);
  const [titulo, setTitulo] = useState(inicial?.titulo ?? "");
  const [editandoTitulo, setEditandoTitulo] = useState(false);
  const amanha = somaDias(partesBR(new Date()).ymd, 1);
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    inicial?.dias.length
      ? inicial.dias.map((d) => {
          const p = partesBR(d.inicio);
          return { ymd: p.ymd, hm: p.hm, dur: d.duracaoMin };
        })
      : [{ ymd: amanha, hm: "08:00", dur: 120 }],
  );
  const [lembretes, setLembretes] = useState<number[]>(LEMBRETES_PADRAO);
  const [editandoLembretes, setEditandoLembretes] = useState(false);
  const [bloqueados, setBloqueados] = useState<Set<string>>(new Set());
  const [ocupados, setOcupados] = useState<(Intervalo & { meu: boolean })[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [dados, agenda] = await Promise.all([
        dadosDoPedido(supabase, requestId, prestadorId),
        horariosOcupados(requestId, prestadorId),
      ]);
      if (!vivo) return;
      setPedido(dados);
      setTitulo((t) => t || tituloSugerido(dados.descricao, dados.categoria));
      setBloqueados(new Set(agenda.bloqueados ?? []));
      setOcupados((agenda.ocupados ?? []).map((o) => ({ inicio: new Date(o.inicio).getTime(), fim: new Date(o.fim).getTime(), meu: o.meu })));
    })();
    return () => {
      vivo = false;
    };
  }, [supabase, requestId, prestadorId]);

  const hoje = partesBR(new Date()).ymd;
  const avisos = useMemo(
    () =>
      linhas.map((l, i) => {
        if (!l.ymd || !l.hm) return "Escolha o dia e o horário.";
        if (l.ymd < hoje) return "Este dia já passou.";
        if (bloqueados.has(l.ymd)) return souPrestador ? "Você marcou este dia como indisponível." : "O profissional não atende neste dia.";
        // nem o profissional nem o cliente podem ter dois serviços no mesmo horário
        const alvo = intervaloDe(isoDeBR(l.ymd, l.hm), l.dur);
        const repetido = linhas.findIndex(
          (o, j) => j < i && o.ymd && o.hm && choqueCom(alvo, [intervaloDe(isoDeBR(o.ymd, o.hm), o.dur)]),
        );
        if (repetido >= 0) return `Mesmo horário do dia ${repetido + 1}.`;
        const choque = choqueCom(alvo, ocupados);
        if (choque) {
          const ini = new Date(choque.inicio).toISOString();
          const faixa = faixaHorario(ini, Math.round((choque.fim - choque.inicio) / 60_000));
          const quem = choque.meu ? "Você" : souPrestador ? "O cliente" : "O profissional";
          return `${quem} já tem um serviço nesse horário (${faixa}).`;
        }
        return "";
      }),
    [linhas, bloqueados, ocupados, hoje, souPrestador],
  );

  function muda(i: number, campo: Partial<Linha>) {
    setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...campo } : l)));
  }

  /** "+ Adicionar dia": sugere o dia seguinte ao último, mesmo horário (pág. 2). */
  function adicionarDia() {
    setLinhas((ls) => {
      const ult = ls[ls.length - 1];
      let ymd = somaDias(ult.ymd, 1);
      // pula os dias que o próprio profissional bloqueou
      for (let n = 0; n < 14 && bloqueados.has(ymd); n++) ymd = somaDias(ymd, 1);
      return [...ls, { ymd, hm: ult.hm, dur: ult.dur }];
    });
  }

  async function enviar() {
    setError("");
    if (avisos.some(Boolean)) return setError("Ajuste os dias marcados em vermelho.");
    setBusy(true);
    const res = await proporDatas({
      requestId,
      titulo,
      providerId: prestadorId,
      dias: linhas.map((l) => ({ inicio: isoDeBR(l.ymd, l.hm), duracaoMin: l.dur })),
    });
    if (!res.ok || !res.agendamentoId) {
      setBusy(false);
      return setError(res.error ?? "Não foi possível enviar.");
    }
    const padrao = [...lembretes].sort().join() === [...LEMBRETES_PADRAO].sort().join();
    if (!padrao) await salvarLembretes(res.agendamentoId, lembretes);
    const conv = conversationId ?? res.conversationId;
    if (conv) notifyNewMessage(conv).catch(() => {});
    setBusy(false);
    onSent?.();
    onClose();
  }

  // portal: ancestral com transform/backdrop-filter prende o `fixed` (armadilha conhecida)
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={onClose}>
      <div
        className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Marcar data"
      >
        <div className="flex items-center justify-between mb-3">
          <p className="inline-flex items-center gap-2 font-semibold text-ink">
            <CalendarDays className="h-5 w-5 text-primary-dark" /> {inicial ? "Reagendar" : "Marcar data"}
          </p>
          <button onClick={onClose} aria-label="Fechar" className="p-1.5 rounded-lg hover:bg-black/[0.04]">
            <X className="h-5 w-5 text-gray" />
          </button>
        </div>

        {/* título editável no lápis */}
        {editandoTitulo ? (
          <input
            autoFocus
            value={titulo}
            maxLength={120}
            onChange={(e) => setTitulo(e.target.value)}
            onBlur={() => setEditandoTitulo(false)}
            onKeyDown={(e) => e.key === "Enter" && setEditandoTitulo(false)}
            className="w-full h-11 px-3 rounded-xl border border-primary outline-none text-[15px] font-semibold"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditandoTitulo(true)}
            className="w-full flex items-start gap-2 text-left font-semibold text-ink text-[17px] leading-snug"
          >
            <span className="flex-1 break-words">{titulo || "Carregando..."}</span>
            <Pencil className="h-4 w-4 text-gray-light mt-1 shrink-0" />
          </button>
        )}

        <div className="mt-3 space-y-1.5 text-sm text-gray">
          <p className="flex items-start gap-2">
            <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
            <span className="break-words">{pedido?.endereco ?? "Endereço do pedido"}</span>
          </p>
          <p>
            Valor:{" "}
            <b className="text-ink">{pedido?.valor != null ? brl(pedido.valor) : "a combinar"}</b>
            {pedido?.valor != null && <span className="text-gray-light"> (proposta aceita)</span>}
          </p>
        </div>

        {/* dias */}
        <div className="mt-4 space-y-2">
          {linhas.map((l, i) => (
            <div key={i} className={`rounded-xl border p-3 ${avisos[i] ? "border-danger/40 bg-danger/[0.03]" : "border-black/10"}`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-gray">Dia {i + 1}</span>
                {linhas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}
                    className="text-xs text-danger"
                  >
                    Remover
                  </button>
                )}
              </div>
              <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                <input
                  type="date"
                  value={l.ymd}
                  min={hoje}
                  onChange={(e) => muda(i, { ymd: e.target.value })}
                  className="h-10 px-2 rounded-lg border border-black/10 text-sm min-w-0"
                  aria-label={`Data do dia ${i + 1}`}
                />
                <input
                  type="time"
                  value={l.hm}
                  step={900}
                  onChange={(e) => muda(i, { hm: e.target.value })}
                  className="h-10 px-2 rounded-lg border border-black/10 text-sm"
                  aria-label={`Horário do dia ${i + 1}`}
                />
                <select
                  value={l.dur}
                  onChange={(e) => muda(i, { dur: Number(e.target.value) })}
                  className="h-10 px-1.5 rounded-lg border border-black/10 text-sm bg-white"
                  aria-label={`Duração do dia ${i + 1}`}
                >
                  {DURACOES.map((d) => (
                    <option key={d.min} value={d.min}>
                      {d.rotulo}
                    </option>
                  ))}
                </select>
              </div>
              <p className="mt-1.5 text-xs text-gray">
                {l.ymd && l.hm ? `${faixaHorario(isoDeBR(l.ymd, l.hm), l.dur)} · ` : ""}{rotuloDuracao(l.dur)}
              </p>
              {avisos[i] && (
                <p className="mt-1.5 text-xs text-danger inline-flex items-center gap-1">
                  <Ban className="h-3.5 w-3.5" /> {avisos[i]}
                </p>
              )}
            </div>
          ))}
          {linhas.length < 14 && (
            <button
              type="button"
              onClick={adicionarDia}
              className="w-full inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-dashed border-black/15 text-sm font-medium text-ink hover:border-primary hover:bg-primary/5"
            >
              <Plus className="h-4 w-4" /> Adicionar dia
            </button>
          )}
        </div>

        {/* meus lembretes */}
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setEditandoLembretes((v) => !v)}
            className="w-full flex items-center gap-2 text-sm text-ink"
          >
            <Bell className="h-4 w-4 text-gray" />
            <span className="flex-1 text-left">
              Lembretes:{" "}
              {lembretes.length
                ? [...lembretes].sort((a, b) => b - a).map((m) => LEMBRETE_OPCOES.find((o) => o.min === m)?.rotulo).join(" · ") + " antes"
                : "nenhum"}
            </span>
            <Pencil className="h-4 w-4 text-gray-light" />
          </button>
          {editandoLembretes && <EscolhaLembretes valor={lembretes} onChange={setLembretes} />}
        </div>

        {error && <p className="text-sm text-danger mt-3">{error}</p>}
        <Button fullWidth className="mt-4" onClick={enviar} loading={busy} disabled={!titulo.trim()}>
          {rotuloEnvio ?? (inicial ? "Enviar nova data" : souPrestador ? "Enviar para o cliente" : "Enviar para o profissional")}
        </Button>
      </div>
    </div>,
    document.body,
  );
}

export function EscolhaLembretes({ valor, onChange }: { valor: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {LEMBRETE_OPCOES.map((o) => {
        const ativo = valor.includes(o.min);
        return (
          <button
            key={o.min}
            type="button"
            onClick={() => onChange(ativo ? valor.filter((m) => m !== o.min) : [...valor, o.min])}
            className={`h-8 px-3 rounded-full text-xs font-medium border transition ${
              ativo ? "border-ink bg-ink text-white" : "border-black/10 text-ink hover:bg-black/[0.03]"
            }`}
          >
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}
