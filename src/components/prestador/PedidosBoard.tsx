"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Zap, Info } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { brl } from "@/lib/pricing";
import { RequestCard, type Req } from "@/components/prestador/RequestCard";



export function PedidosBoard({
  requests,
  providerId,
  providerName,
  rating,
  jobsDone,
  monthNet,
  monthLabel,
  defaultAdvancePct = 0,
  busy = false,
  vitrine = false,
}: {
  requests: Req[];
  providerId: string;
  providerName: string;
  rating: number;
  jobsDone: number;
  monthNet: number;
  /** Nome do mês corrente — o rótulo dizia só "no mês" e confundia. */
  monthLabel?: string;
  defaultAdvancePct?: number;
  busy?: boolean;
  /** Conta de vitrine (`fix_badge`): só recebe pedido de conta de teste. */
  vitrine?: boolean;
}) {
  /**
   * ONLINE/OFFLINE (Fixly 14, pág. 5): *"deixar os pedidos normais quando tá
   * offline, menos o express, daí quando está online podem vir os express"*.
   *
   * Antes, offline escondia a lista INTEIRA — inclusive orçamento, que não
   * tem pressa nenhuma — e o interruptor nem era guardado: cada recarga
   * voltava para online. Agora offline quer dizer "não posso sair agora", que
   * é exatamente o que o Express exige; o resto continua chegando.
   * A escolha fica no aparelho (localStorage) e é lida depois da montagem,
   * para o HTML do servidor e o primeiro render do navegador baterem.
   */
  const [online, setOnline] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem("fixly_prestador_online") === "0") setOnline(false);
    } catch { /* navegador sem storage: fica online */ }
  }, []);
  function alternarOnline() {
    setOnline((v) => {
      try { localStorage.setItem("fixly_prestador_online", v ? "0" : "1"); } catch { /* ignora */ }
      return !v;
    });
  }
  const router = useRouter();
  const expressEscondidos = online ? 0 : requests.filter((r) => r.urgent && !r.direct).length;
  const visiveis = online ? requests : requests.filter((r) => !r.urgent || r.direct);

  /**
   * Pedido novo aparece NA HORA. Sem isto, o prestador só descobria no
   * `AutoRefresh` de 15 s — e o dono cobrou que fosse imediato.
   * O Realtime respeita a RLS: só chega evento de pedido que ele já poderia
   * ler. O AutoRefresh continua no ar como rede de segurança (aba que dormiu,
   * wi-fi que caiu, websocket derrubado).
   */
  useEffect(() => {
    const supabase = createClient();
    const canal = supabase
      .channel("pedidos-abertos")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "service_requests" },
        () => router.refresh(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, [router]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-ink text-white p-6 relative overflow-hidden">
        <div className="absolute -top-12 -right-8 h-48 w-48 rounded-full bg-primary/20 blur-3xl" />
        <div className="flex items-center justify-between relative">
          <div>
            <p className="text-white/60 text-sm">Olá, {providerName.split(" ")[0]}</p>
            <p className="text-xl font-bold">
              {busy ? "Você está ocupado" : online ? "Você está online" : "Você está offline"}
            </p>
            {busy && <p className="text-warning text-sm mt-0.5">Em um serviço agora — conclua para receber novos pedidos.</p>}
          </div>
          {busy ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-warning bg-warning/15 px-3 py-1.5 rounded-full self-start">
              Ocupado
            </span>
          ) : (
            <button
              onClick={alternarOnline}
              aria-label={online ? "Ficar offline" : "Ficar online"}
              className={`h-8 w-14 rounded-full p-1 transition ${online ? "bg-success" : "bg-white/20"}`}
            >
              <span className={`block h-6 w-6 rounded-full bg-white transition ${online ? "translate-x-6" : ""}`} />
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3 mt-5 relative">
          <Stat label="Avaliação" value={jobsDone > 0 ? rating.toFixed(1) : "Novo"} />
          <Stat label="Serviços" value={String(jobsDone)} />
          <Stat label={monthLabel ? `Ganhos em ${monthLabel}` : "Ganhos no mês"} value={brl(monthNet)} />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-ink">Pedidos disponíveis</h2>
          <span className="text-sm text-gray-light">{visiveis.length} esperando você</span>
        </div>

        {vitrine && (
          <div className="mb-3 flex items-start gap-2 rounded-xl bg-info/10 text-ink px-4 py-3 text-sm">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-info" />
            <span>
              Esta é uma <b>conta de vitrine</b>: ela só recebe pedidos de contas de teste e
              pedidos feitos direto pelo seu perfil. Para receber os pedidos dos clientes da
              região, fale com o suporte.
            </span>
          </div>
        )}
        {!busy && !online && expressEscondidos > 0 && (
          <div className="mb-3 flex items-center gap-2 rounded-xl bg-black/[0.04] px-4 py-3 text-sm text-gray">
            <Zap className="h-4 w-4 shrink-0 text-danger" />
            {expressEscondidos === 1 ? "1 pedido Express aguarda" : `${expressEscondidos} pedidos Express aguardam`} — fique online para ver.
          </div>
        )}

        {busy ? (
          <div className="bg-white rounded-2xl border border-black/5 p-10 text-center text-gray">
            Você está <b>ocupado</b> em um serviço. Conclua o atual para pegar novos pedidos.
          </div>
        ) : visiveis.length === 0 ? (
          <div className="bg-white rounded-2xl border border-black/5 p-10 text-center">
            <Inbox className="h-9 w-9 text-gray-light mx-auto mb-2" strokeWidth={1.5} />
            <p className="text-ink font-medium">Nenhum pedido novo no momento</p>
            <p className="text-sm text-gray-light mt-1">
              Pedidos da sua categoria e dentro do seu raio aparecem aqui. Os que você já
              respondeu ficam na aba <b className="text-ink">Trabalho</b>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visiveis.map((r) => (
              <RequestCard key={r.id} r={r} defaultAdvancePct={defaultAdvancePct} currentUserId={providerId} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/10 px-3 py-2.5">
      <p className="text-lg font-bold">{value}</p>
      <p className="text-[11px] text-white/50">{label}</p>
    </div>
  );
}
