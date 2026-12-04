"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, MapPin, Pencil, Bell, Check, X, ExternalLink, Download, MessageSquare, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { brl } from "@/lib/pricing";
import {
  COR_STATUS,
  LEMBRETES_PADRAO,
  arquivoIcs,
  linkGoogleAgenda,
  linkMapa,
  rotuloDia,
  rotuloLembretes,
  statusDaAgenda,
} from "@/lib/agenda";
import { cancelarDatas, editarTituloAgenda, responderDatas, salvarLembretes } from "@/app/(app)/app/agenda.actions";
import { notifyNewMessage } from "@/app/(app)/app/notify.actions";
import { dadosDoPedido, type DadosDoPedido } from "./dadosDoPedido";
import { AgendaComposer, EscolhaLembretes } from "./AgendaComposer";

type Ag = {
  id: string;
  request_id: string;
  conversation_id: string | null;
  provider_id: string;
  client_id: string;
  titulo: string;
  status: string;
  sugestao: string | null;
};
type Dia = { inicio: string; duracao_min: number };

/**
 * O CARD DE AGENDAMENTO — o mesmo no chat e no Calendário (PDF, pág. 1–3).
 *
 * Lê tudo pelo navegador, com a RLS da 0043 (só as duas pontas enxergam).
 * `refreshKey` muda a cada mensagem nova da conversa: quando a outra ponta
 * confirma, a mensagem "Data confirmada" chega pelo Realtime e TODOS os cards
 * da conversa se releem — sem um segundo canal só para a agenda.
 */
export function AgendaCard({
  agendamentoId,
  currentUserId,
  refreshKey = 0,
  contexto = "chat",
  servicoHref,
}: {
  agendamentoId: string;
  currentUserId: string;
  refreshKey?: number;
  contexto?: "chat" | "calendario";
  /** tela do pedido — onde mora o chat e o cancelamento do SERVIÇO */
  servicoHref?: string;
}) {
  const supabase = useState(() => createClient())[0];
  const [ag, setAg] = useState<Ag | null>(null);
  const [dias, setDias] = useState<Dia[]>([]);
  const [pedido, setPedido] = useState<DadosDoPedido | null>(null);
  const [meus, setMeus] = useState<number[]>(LEMBRETES_PADRAO);
  const [modo, setModo] = useState<"" | "outra" | "lembretes" | "titulo" | "reagendar">("");
  const [sugestao, setSugestao] = useState("");
  const [titulo, setTitulo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const carregar = useCallback(async () => {
    const { data: a } = await supabase
      .from("agendamentos")
      .select("id, request_id, conversation_id, provider_id, client_id, titulo, status, sugestao")
      .eq("id", agendamentoId)
      .maybeSingle();
    if (!a) return;
    const [{ data: d }, { data: l }, dados] = await Promise.all([
      supabase.from("agendamento_dias").select("inicio, duracao_min").eq("agendamento_id", agendamentoId).order("inicio"),
      supabase
        .from("agendamento_lembretes")
        .select("offsets_min")
        .eq("agendamento_id", agendamentoId)
        .eq("user_id", currentUserId)
        .maybeSingle(),
      dadosDoPedido(supabase, (a as Ag).request_id, (a as Ag).provider_id),
    ]);
    setAg(a as Ag);
    setTitulo((a as Ag).titulo);
    setDias((d as Dia[]) ?? []);
    setMeus((l as { offsets_min: number[] } | null)?.offsets_min ?? LEMBRETES_PADRAO);
    setPedido(dados);
  }, [supabase, agendamentoId, currentUserId]);

  useEffect(() => {
    carregar();
  }, [carregar, refreshKey]);

  if (!ag) {
    return <div className="h-24 w-full max-w-sm rounded-2xl bg-white border border-black/5 animate-pulse" />;
  }

  const souPrestador = ag.provider_id === currentUserId;
  const souCliente = ag.client_id === currentUserId;
  const st = statusDaAgenda(ag.status, pedido?.status);
  const cor = COR_STATUS[st];
  const vivo = ["aguardando", "confirmado", "outra_data"].includes(ag.status) && !["concluido", "cancelado"].includes(pedido?.status ?? "");

  // card antigo (reagendado): só um registro discreto no histórico do chat
  if (ag.status === "substituido") {
    return (
      <div className="w-full max-w-sm rounded-2xl border border-black/5 bg-white/70 px-4 py-3 text-sm text-gray-light">
        <CalendarDays className="inline h-4 w-4 -mt-0.5 mr-1" />
        <span className="line-through">{dias.map((d) => rotuloDia(d.inicio)).join("; ")}</span> · reagendado
      </div>
    );
  }

  async function agir(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError("");
    const res = await fn();
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Não foi possível concluir.");
    setModo("");
    if (ag?.conversation_id) notifyNewMessage(ag.conversation_id).catch(() => {});
    carregar();
  }

  const eventos = dias.map((d) => ({
    titulo: ag.titulo,
    endereco: pedido?.endereco ?? null,
    inicio: d.inicio,
    duracaoMin: d.duracao_min,
  }));

  function baixarIcs() {
    const blob = new Blob([arquivoIcs(eventos, ag!.id, meus)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fixly-agendamento.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-black/10 bg-white p-4 shadow-sm text-left">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray">
          <CalendarDays className="h-4 w-4 text-primary-dark" /> Agendamento
        </span>
        <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${cor.fundo} ${cor.texto.replace("line-through", "")}`}>
          {cor.rotulo}
        </span>
      </div>

      {/* título (lápis só para o profissional) */}
      {modo === "titulo" ? (
        <div className="mt-2 flex gap-2">
          <input
            autoFocus
            value={titulo}
            maxLength={120}
            onChange={(e) => setTitulo(e.target.value)}
            className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-primary outline-none text-sm font-semibold"
          />
          <Button size="sm" loading={busy} onClick={() => agir(() => editarTituloAgenda(ag.id, titulo))}>
            Salvar
          </Button>
        </div>
      ) : (
        <p className={`mt-2 font-semibold text-ink leading-snug break-words ${st === "cancelado" ? "line-through text-gray" : ""}`}>
          {ag.titulo}
          {souPrestador && vivo && (
            <button onClick={() => setModo("titulo")} aria-label="Editar título" className="ml-1.5 align-middle">
              <Pencil className="inline h-3.5 w-3.5 text-gray-light" />
            </button>
          )}
        </p>
      )}

      <div className="mt-2 space-y-1 text-sm text-gray">
        {pedido?.endereco && (
          <p className="flex items-start gap-1.5">
            <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
            <span className="break-words">{pedido.endereco}</span>
          </p>
        )}
        <p>
          Valor: <b className="text-ink">{pedido?.valor != null ? brl(pedido.valor) : "a combinar"}</b>
          {pedido?.valor != null && <span className="text-gray-light"> (proposta aceita)</span>}
        </p>
      </div>

      <ul className={`mt-2.5 space-y-1 text-sm ${st === "cancelado" ? "line-through text-gray-light" : "text-ink"}`}>
        {dias.map((d, i) => (
          <li key={d.inicio} className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${cor.ponto}`} />
            {dias.length > 1 && <span className="text-gray-light">Dia {i + 1}:</span>}
            <span className="font-medium">{rotuloDia(d.inicio)}</span>
          </li>
        ))}
      </ul>

      {ag.status === "outra_data" && ag.sugestao && (
        <p className="mt-2 text-sm bg-warning/10 rounded-lg px-3 py-2 text-ink break-words">
          Sugestão do cliente: {ag.sugestao}
        </p>
      )}

      {/* meus lembretes */}
      {vivo && (
        <div className="mt-3">
          <button onClick={() => setModo(modo === "lembretes" ? "" : "lembretes")} className="w-full flex items-center gap-2 text-xs text-gray">
            <Bell className="h-3.5 w-3.5" />
            <span className="flex-1 text-left">Meus lembretes: {rotuloLembretes(meus)}</span>
            <Pencil className="h-3.5 w-3.5 text-gray-light" />
          </button>
          {modo === "lembretes" && (
            <div>
              <EscolhaLembretes valor={meus} onChange={setMeus} />
              <Button size="sm" className="mt-2" loading={busy} onClick={() => agir(() => salvarLembretes(ag.id, meus))}>
                Salvar lembretes
              </Button>
            </div>
          )}
        </div>
      )}

      {/* "Outra data" com sugestão opcional */}
      {modo === "outra" && (
        <div className="mt-3">
          <textarea
            value={sugestao}
            maxLength={300}
            onChange={(e) => setSugestao(e.target.value)}
            rows={2}
            placeholder="Ex.: pode ser sábado de manhã?"
            className="w-full rounded-lg border border-black/10 p-2.5 text-sm outline-none focus:border-primary"
          />
          <div className="flex gap-2 mt-2">
            <Button size="sm" variant="outline" onClick={() => setModo("")}>
              Voltar
            </Button>
            <Button size="sm" loading={busy} onClick={() => agir(() => responderDatas(ag.id, "outra_data", sugestao))}>
              Pedir outra data
            </Button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-danger mt-2">{error}</p>}

      {/* AÇÕES — por papel e situação */}
      {vivo && modo === "" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {souCliente && ag.status === "aguardando" && (
            <>
              <Button size="sm" loading={busy} onClick={() => agir(() => responderDatas(ag.id, "confirmar"))}>
                <Check className="h-4 w-4" /> Confirmar
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModo("outra")}>
                Outra data
              </Button>
            </>
          )}
          {souCliente && ag.status === "confirmado" && (
            <Button size="sm" variant="outline" onClick={() => setModo("outra")}>
              <RefreshCw className="h-4 w-4" /> Reagendar
            </Button>
          )}
          {souPrestador && contexto === "chat" && ag.conversation_id && (
            <Button size="sm" variant={ag.status === "outra_data" ? "primary" : "outline"} onClick={() => setModo("reagendar")}>
              <RefreshCw className="h-4 w-4" /> {ag.status === "outra_data" ? "Propor nova data" : "Reagendar"}
            </Button>
          )}
          {souPrestador && contexto === "calendario" && servicoHref && (
            <Link href={servicoHref} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-black/10 text-sm font-semibold text-ink">
              <RefreshCw className="h-4 w-4" /> Reagendar
            </Link>
          )}
          <Button size="sm" variant="ghost" className="text-danger" loading={busy} onClick={() => agir(() => cancelarDatas(ag.id))}>
            <X className="h-4 w-4" /> Cancelar data
          </Button>
        </div>
      )}

      {/* atalhos: conversa, mapa, Google Agenda, .ics */}
      {(st === "confirmado" || contexto === "calendario") && st !== "cancelado" && (
        <div className="mt-3 pt-3 border-t border-black/5 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-primary-dark">
          {contexto === "calendario" && servicoHref && (
            <Link href={servicoHref} className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" /> Abrir conversa
            </Link>
          )}
          {pedido?.endereco && (
            <a href={linkMapa(pedido.endereco)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> Abrir no mapa
            </a>
          )}
          {st === "confirmado" &&
            eventos.map((e, i) => (
              <a key={e.inicio} href={linkGoogleAgenda(e)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1">
                <ExternalLink className="h-3.5 w-3.5" /> Google Agenda{eventos.length > 1 ? ` (dia ${i + 1})` : ""}
              </a>
            ))}
          {st === "confirmado" && (
            <button onClick={baixarIcs} className="inline-flex items-center gap-1">
              <Download className="h-3.5 w-3.5" /> Arquivo de agenda (.ics)
            </button>
          )}
        </div>
      )}

      {vivo && contexto === "chat" && (
        <p className="mt-2 text-[11px] text-gray-light">
          Cancelar a data não cancela o serviço. Para cancelar o serviço, use o botão da tela do pedido.
        </p>
      )}

      {modo === "reagendar" && ag.conversation_id && (
        <AgendaComposer
          requestId={ag.request_id}
          conversationId={ag.conversation_id}
          currentUserId={currentUserId}
          inicial={{ titulo: ag.titulo, dias: dias.map((d) => ({ inicio: d.inicio, duracaoMin: d.duracao_min })) }}
          onClose={() => setModo("")}
          onSent={carregar}
        />
      )}
    </div>
  );
}
