"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Star, MessageSquare, CheckCircle2, Lock, ShieldCheck, BadgeCheck, ExternalLink, Zap, CreditCard, AlertTriangle, Plus, CalendarPlus, Package } from "lucide-react";
import { rotuloMaterial } from "@/lib/material";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CategoryIcon } from "@/components/ui/icons";
import { RouteMap } from "@/components/map/RouteMap";
import { usePosicaoAoVivo } from "@/components/map/usePosicaoAoVivo";
import { ConversationThread } from "@/components/chat/ConversationThread";
import { UnreadBadge } from "@/components/chat/UnreadBadge";
import {
  approveService,
  approveAdvance,
  processPayment,
  skipPayment,
  cancelPendingPayment,
  simulateSandboxPayment,
  type CardPayload,
} from "@/app/(app)/app/contratante/pay.actions";
import { notifyCounter } from "@/app/(app)/app/notify.actions";
import { ServiceChatBox } from "@/components/chat/ServiceChatBox";
import { AgendaComposer } from "@/components/agenda/AgendaComposer";
import { ExpressEtapas } from "@/components/contratante/ExpressEtapas";
import { ReportButton } from "@/components/ui/ReportButton";
import { EditRequestDialog } from "@/components/contratante/EditRequestDialog";
import { CancelServiceDialog } from "@/components/contratante/CancelServiceDialog";
import { WalletPayButton, useCarteirasDoAparelho, LogoGoogle, LogoApple, type Carteira } from "@/components/contratante/WalletPayButton";
import { Zap as ZapIcon } from "lucide-react";
import { CardForm } from "@/components/contratante/CardForm";
import { ResumoContratacao } from "@/components/legal/ResumoContratacao";
import { PixPanel } from "@/components/contratante/PixPanel";
import { brl, paymentBreakdown, chargedTotal, prazoParaAprovar, type PayMethod } from "@/lib/pricing";
import { providerReputation } from "@/lib/reputation";
import { rodadasRestantes, rotuloDaNegociacao } from "@/lib/negotiation";

type Service = {
  id: string;
  description: string;
  material?: string | null;
  cancelled_by?: string | null;
  cancel_reason?: string | null;
  status: string;
  urgent: boolean;
  address: string | null;
  lat: number | null;
  lng: number | null;
  estimated_price: number | null;
  final_price: number | null;
  /** Taxa de deslocamento combinada — já embutida em `final_price`. */
  travel_fee: number | null;
  mode: string | null;
  rating: number | null;
  review: string | null;
  provider_id: string | null;
  /** Pedido mandado direto a um profissional (veio do Profiler). */
  target_provider_id: string | null;
  photos: string[] | null;
  advance_pct: number | null;
  advance_approved: boolean | null;
  /** Preenchido quando o profissional sinaliza que terminou (falta aprovar). */
  provider_done_at: string | null;
  /** Serviço que correu sem cobrança (Selo Fix nos dois lados). */
  no_charge: boolean | null;
  /** Carimbos da política de cancelamento (0036). */
  created_at?: string | null;
  accepted_at?: string | null;
  departed_at?: string | null;
  started_at?: string | null;
  category: { name: string; slug: string } | null;
  provider: { full_name: string; rating: number | null; jobs_done: number | null; avatar_path: string | null; lat: number | null; lng: number | null; seal_active?: boolean | null } | null;
  payment: { amount: number; fee: number; gateway_fee: number; provider_net: number; method: string; status: string; advance_pct: number | null; advance_amount: number | null; advance_fee: number | null } | null;
};

type Proposal = {
  id: string;
  price: number;
  /** Deslocamento cobrado à parte — o total é `price + travel_fee`. */
  travel_fee: number | null;
  eta_minutes: number | null;
  advance_pct: number | null;
  counter_price: number | null;
  counter_status: string | null;
  /** Quem fez a última oferta pendente (contratante ou prestador). */
  counter_by: string | null;
  /** Valores já gastos na negociação (limite de 4 — ver lib/negotiation). */
  counter_rounds: number | null;
  provider: {
    id: string;
    full_name: string;
    handle: string | null;
    rating: number | null;
    jobs_done: number | null;
    seal_active: boolean | null;
    avatar_path: string | null;
    category: { name: string; slug: string } | null;
  } | null;
};

/** Filtros da lista de propostas (pedido do dono: selo e nº de serviços). */
type FiltroPropostas = "todas" | "selo" | "experientes";
/** Corte de "experiente" — mesma leitura de "quantidade de serviços prestados". */
/**
 * Valor INICIAL do filtro "N+ serviços" — não é mais um teto fixo.
 *
 * Até o Fixly 12 isto era uma constante e o botão dizia sempre "10+ serviços".
 * O dono pediu campo livre: *"o usuário escolhe quantos serviços ele deseja que
 * o prestador tenha executado"*. O 10 continua sendo o que aparece de saída,
 * porque era o número que ele já conhecia.
 */
const MIN_SERVICOS_PADRAO = 10;

function avatarUrl(path: string | null | undefined): string | null {
  return path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${path}` : null;
}
// `service.photos` já chega como URLs assinadas (bucket privado `pedidos`).

/**
 * Apple Pay e Google Pay saíram daqui (31/07/2026).
 *
 * Eles estavam listados, mas caíam no MESMO formulário de cartão — o usuário
 * escolhia "Apple Pay" e recebia campos de número/CVV, que é o contrário do que
 * a carteira promete (autenticar no aparelho, sem digitar cartão).
 *
 * Para valer de verdade, a carteira precisa do **Payment Brick** do Mercado
 * Pago (o botão é renderizado por eles, o cartão nunca chega ao formulário) e,
 * no caso do Apple Pay, do domínio registrado na Apple + habilitação na conta
 * MP. É trabalho próprio, não um item de lista. Enquanto isso não existe, é
 * mais honesto não oferecer: o tipo `PayMethod` continua aceitando os dois,
 * então nada quebra quando forem implementados.
 */
type OpcaoPagamento = { key: PayMethod; label: string; Icon: React.ComponentType<{ className?: string }> };

const METHODS: OpcaoPagamento[] = [
  { key: "pix", label: "Pix", Icon: Zap },
  { key: "cartao", label: "Cartão", Icon: CreditCard },
];

/**
 * Google Pay e Apple Pay, cada um com o seu botão. Rodam no **Stripe** — o
 * Mercado Pago não oferece esses meios no Brasil. Só entram na lista quando o
 * servidor tem credencial; a que o aparelho não tem aparece desligada.
 */
const CARTEIRAS: OpcaoPagamento[] = [
  { key: "google_pay", label: "Google Pay", Icon: LogoGoogle },
  { key: "apple_pay", label: "Apple Pay", Icon: LogoApple },
];

const ehCarteira = (m: PayMethod): m is Carteira => m === "google_pay" || m === "apple_pay";

export function ServiceDetail({
  service,
  currentUserId,
  conversationId,
  proposals = [],
  canSkipPayment = false,
  semAlcance = false,
  carteirasAtivas = false,
  pixPendente = null,
  gatewayDeTeste = false,
}: {
  service: Service;
  currentUserId: string;
  conversationId: string | null;
  proposals?: Proposal[];
  /** Selo Fix nos dois lados — libera seguir sem passar pelo gateway. */
  canSkipPayment?: boolean;
  /** O disparo não alcançou nenhum profissional (avisar em vez de deixar mudo). */
  semAlcance?: boolean;
  /** Stripe configurado no servidor — libera Apple Pay / Google Pay. */
  carteirasAtivas?: boolean;
  /**
   * Cobrança Pix que já existe e ainda não foi paga, recuperada do gateway
   * pela página. É o que faz o QR sobreviver a sair e voltar para a tela.
   */
  pixPendente?: { code: string; base64?: string; expiresAt?: string } | null;
  /** Gateway em sandbox (`TEST-`): o QR não é pago por app de banco. */
  gatewayDeTeste?: boolean;
}) {
  const router = useRouter();
  // Express a caminho: posição real do profissional (0044), no lugar da animação
  const aoVivo = usePosicaoAoVivo(service.id, !!service.urgent && service.status === "a_caminho");
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(service.rating ?? 0);
  const [comment, setComment] = useState(service.review ?? "");
  const [reviewErr, setReviewErr] = useState("");
  const [reviewSent, setReviewSent] = useState(!!(service.rating && service.review));
  const [showChat, setShowChat] = useState(false);
  const [method, setMethod] = useState<PayMethod>("pix");
  const carteiras = useCarteirasDoAparelho(carteirasAtivas);
  const [payErr, setPayErr] = useState("");
  /**
   * O Pix da tela tem duas origens: a cobrança que acabou de ser criada
   * (`pixLocal`) e a que já existia e veio do gateway com a página
   * (`pixPendente`). `trocandoMetodo` some com as duas no instante em que o
   * cliente pede outra forma de pagamento — sem esperar o `router.refresh()`,
   * senão o QR velho fica piscando na tela depois de cancelado.
   */
  const [pixLocal, setPixLocal] = useState<{ code: string; base64?: string; expiresAt?: string } | null>(null);
  const [trocandoMetodo, setTrocandoMetodo] = useState(false);
  const pix = trocandoMetodo ? null : (pixLocal ?? pixPendente);
  const [showCancel, setShowCancel] = useState(false);
  const [counterFor, setCounterFor] = useState<string | null>(null);
  /** profissional com quem o cliente está marcando data (Fixly 15, pág. 5) */
  const [marcarCom, setMarcarCom] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState(0);
  const [counterValue, setCounterValue] = useState("");
  const [acceptErr, setAcceptErr] = useState("");
  const [filtro, setFiltro] = useState<FiltroPropostas>("todas");
  const [minServicos, setMinServicos] = useState<number>(MIN_SERVICOS_PADRAO);

  /**
   * Contra-proposta do contratante. Passa pela RPC `counter_proposal`: a policy
   * de update em `proposals` virou admin-only, senão dava para reescrever o
   * PREÇO da proposta alheia e aceitar por outro valor.
   */
  async function sendCounter(p: Proposal) {
    const v = Number(counterValue);
    if (!v || v <= 0) return;
    setBusy(true);
    setAcceptErr("");
    const supabase = createClient();
    const { error } = await supabase.rpc("counter_proposal", { p_proposal_id: p.id, p_price: v });
    setBusy(false);
    if (error) return setAcceptErr(error.message);
    await notifyCounter(p.id);
    setCounterFor(null);
    setCounterValue("");
    router.refresh();
  }

  /** Resposta à contra-proposta que veio DO PRESTADOR. */
  async function answerCounter(p: Proposal, accept: boolean) {
    setBusy(true);
    setAcceptErr("");
    const supabase = createClient();
    const { error } = await supabase.rpc("respond_counter", { p_proposal_id: p.id, p_accept: accept });
    setBusy(false);
    if (error) return setAcceptErr(error.message);
    router.refresh();
  }

  async function doApproveAdvance() {
    setBusy(true);
    try {
      await approveAdvance(service.id);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  /**
   * EXPRESS = urgente. Ponto.
   *
   * 🔴 Aqui estava a tarja que sumia (Fixly 13, pág. 2): *"em editar, na
   * alteração para express, ele não fica aparecendo express ao lado de
   * eletricista"*.
   *
   * A regra tinha um `&& service.mode !== "orcamento"` a mais. O cliente
   * abria o lápis, ligava "É urgente? (vira EXPRESS)", salvava — e nada
   * aparecia, porque o pedido tinha nascido pela modalidade "Solicitar
   * serviço" (`mode = 'orcamento'`). O `urgent` gravava certo; quem escondia
   * a tarja era esta linha.
   *
   * E ela estava sozinha nessa leitura: o lado do PROFISSIONAL sempre marcou
   * EXPRESS só por `urgent` (`PedidosBoard`, tanto no card do pedido quanto
   * no aviso "o cliente precisa de atendimento agora"). Ou seja, os dois
   * lados do mesmo pedido discordavam — ele via EXPRESS, o cliente não.
   *
   * A visita técnica não se perde: quem decide se ainda falta orçamento é
   * `awaitingQuote`, logo abaixo, que continua olhando `mode`. Uma reforma
   * urgente mostra as duas coisas — a tarja EXPRESS e o aviso do orçamento.
   */
  const express = !!service.urgent;
  /** Editar só faz sentido enquanto ninguém aceitou o pedido. */
  const podeEditar = !service.provider_id && !["concluido", "cancelado"].includes(service.status);
  const canCancel = !["concluido", "cancelado"].includes(service.status);
  const isPaid = ["a_caminho", "em_andamento"].includes(service.status);

  const awaiting = !service.provider_id && ["buscando", "proposta_enviada"].includes(service.status);

  /**
   * Contagens dos filtros. Ficam FORA do filtro aplicado de propósito: o rótulo
   * do botão precisa dizer quantas existem ("Com Selo Fixly (2)"), e não
   * quantas sobraram do filtro que já está ligado.
   */
  const comSelo = proposals.filter(
    (p) => providerReputation(p.provider?.rating, p.provider?.jobs_done, p.provider?.seal_active).elite,
  ).length;
  const experientes = proposals.filter((p) => (p.provider?.jobs_done ?? 0) >= minServicos).length;
  const propostasVisiveis = proposals.filter((p) => {
    if (filtro === "selo") {
      return providerReputation(p.provider?.rating, p.provider?.jobs_done, p.provider?.seal_active).elite;
    }
    if (filtro === "experientes") return (p.provider?.jobs_done ?? 0) >= minServicos;
    return true;
  });
  const awaitingQuote = service.mode === "orcamento" && !!service.provider_id && !service.final_price && service.status !== "concluido";
  const toPay = service.status === "aceito" && !!service.final_price;

  /**
   * Aceita a proposta. Vai pelo `accept_proposal` no banco, que:
   *  - recusa aceitar enquanto houver contra-proposta PENDENTE (era o bug de
   *    "mandei contraproposta e ele pulou pro pagamento com o valor antigo");
   *  - usa o preço da proposta (já negociado), não um valor vindo do cliente;
   *  - recusa as outras propostas do mesmo pedido.
   */
  async function accept(p: Proposal) {
    if (!p.provider) return;
    setBusy(true);
    setAcceptErr("");
    const supabase = createClient();
    const { error } = await supabase.rpc("accept_proposal", { p_proposal_id: p.id });
    setBusy(false);
    if (error) return setAcceptErr(error.message);
    router.refresh();
  }

  async function pay(card?: CardPayload) {
    setBusy(true);
    setPayErr("");
    try {
      const res = await processPayment(service.id, method, card);
      if (!res.ok) return setPayErr([res.error, res.detail].filter(Boolean).join(" — ") || "Falha no pagamento.");
      // PIX volta pendente com QR: mostra o QR e espera a confirmação
      if (res.status === "pendente" && res.pixQrCode) {
        setPixLocal({ code: res.pixQrCode, base64: res.pixQrCodeBase64, expiresAt: res.pixExpiresAt });
        setTrocandoMetodo(false);
        return;
      }
      router.refresh();
    } catch (e: any) {
      setPayErr(e?.message ?? "Não conseguimos falar com o meio de pagamento. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Cliente desistiu do Pix e quer pagar de outro jeito.
   *
   * Encerra a cobrança pendente (aqui e no gateway) e devolve a escolha de
   * meio de pagamento. Sem este caminho, quem gerou um Pix ficava preso nele:
   * a trava de cobrança dupla recusava cartão, e o QR nem sempre estava à mão.
   */
  async function trocarMetodo() {
    setBusy(true);
    setPayErr("");
    try {
      const res = await cancelPendingPayment(service.id);
      // pagou enquanto isso: não há o que trocar, a tela só precisa atualizar
      if (res.paid) return router.refresh();
      if (!res.ok) return setPayErr(res.error ?? "Não foi possível encerrar a cobrança.");
      setPixLocal(null);
      setTrocandoMetodo(true);
      router.refresh();
    } catch (e: any) {
      setPayErr(e?.message ?? "Não foi possível encerrar a cobrança.");
    } finally {
      setBusy(false);
    }
  }

  /** 🧪 Só com gateway de teste e conta de teste — o servidor reconfere os dois. */
  async function simularPagamento() {
    setBusy(true);
    setPayErr("");
    try {
      const res = await simulateSandboxPayment(service.id);
      if (!res.ok) return setPayErr(res.error ?? "Não foi possível simular o pagamento.");
      setPixLocal(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  /** Selo Fix: segue o fluxo sem gateway. O servidor reconfere os dois selos. */
  async function skip() {
    setBusy(true);
    setPayErr("");
    try {
      const res = await skipPayment(service.id);
      if (!res.ok) return setPayErr(res.error ?? "Não foi possível seguir sem cobrança.");
      router.refresh();
    } catch (e: any) {
      setPayErr(e?.message ?? "Não foi possível seguir sem cobrança.");
    } finally {
      setBusy(false);
    }
  }

  const inProgress = ["aceito", "a_caminho", "em_andamento"].includes(service.status);
  const done = service.status === "concluido";
  const dest = service.lat && service.lng ? { lat: service.lat, lng: service.lng } : { lat: -23.55, lng: -46.63 };
  const origin = service.provider?.lat && service.provider?.lng ? { lat: service.provider.lat, lng: service.provider.lng } : null;
  const val = service.final_price ?? service.estimated_price ?? 0;

  const [approveErr, setApproveErr] = useState("");
  async function approve() {
    setBusy(true);
    setApproveErr("");
    try {
      const res = await approveService(service.id);
      if (!res.ok) return setApproveErr(res.error ?? "Não foi possível aprovar.");
      router.refresh();
    } catch (e: any) {
      setApproveErr(e?.message ?? "Não foi possível aprovar agora.");
    } finally {
      setBusy(false);
    }
  }
  const canApprove = ["a_caminho", "em_andamento"].includes(service.status);
  const prazoAprovar = prazoParaAprovar(service.provider_done_at);

  async function submitReview() {
    if (rating < 1) return setReviewErr("Dê uma nota de 1 a 5 estrelas.");
    if (comment.trim().length < 5) return setReviewErr("Escreva um comentário sobre o serviço.");
    setReviewErr("");
    setBusy(true);
    const supabase = createClient();
    await supabase.from("service_requests").update({ rating, review: comment.trim() }).eq("id", service.id);
    setBusy(false);
    setReviewSent(true);
    router.refresh();
  }

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <Link href="/app/contratante/historico" className="inline-flex items-center gap-1 text-sm text-gray hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Voltar
      </Link>

      {/* Cabeçalho */}
      <div className="bg-white rounded-2xl border border-black/5 p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-canvas text-ink">
              <CategoryIcon slug={service.category?.slug} className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-bold text-ink">{service.category?.name ?? "Serviço"}</p>
                {express && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-danger bg-danger/10 px-2 py-0.5 rounded-full">
                    <ZapIcon className="h-3 w-3" /> EXPRESS
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-light">{service.address ?? "—"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {podeEditar && (
              <EditRequestDialog
                requestId={service.id}
                descricaoAtual={service.description}
                urgenteAtual={service.urgent}
                enderecoAtual={service.address}
              />
            )}
            <Badge status={service.status} />
          </div>
        </div>
        {/* Fixly 15, pág. 7: cancelamento "bem explícito" — não só o selo cinza */}
        {service.status === "cancelado" && (
          <div className="mt-4 rounded-2xl bg-danger text-white px-5 py-4">
            <p className="font-bold text-lg flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" /> Serviço cancelado
            </p>
            <p className="text-sm text-white/90 mt-1">
              {service.cancelled_by === currentUserId
                ? "Você cancelou este serviço."
                : service.cancelled_by
                  ? "O profissional cancelou este serviço."
                  : "Este serviço foi cancelado."}
              {service.cancel_reason ? ` Motivo: ${service.cancel_reason}` : ""}
            </p>
          </div>
        )}
        <p className="text-sm text-gray bg-canvas rounded-xl px-4 py-3 mt-4">
          {service.description}
          {rotuloMaterial(service.material) && (
            <span className="mt-2 flex items-center gap-1 text-[12px] font-semibold text-[#7a5600]">
              <Package className="h-3.5 w-3.5" /> {rotuloMaterial(service.material)}
            </span>
          )}
        </p>
        {(service.photos ?? []).length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {(service.photos ?? []).map((ph) => (
              <a key={ph} href={ph} rel="noreferrer" className="h-20 w-20 rounded-xl overflow-hidden bg-canvas border border-black/5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph} alt="Foto do serviço" className="h-full w-full object-cover hover:scale-105 transition" />
              </a>
            ))}
          </div>
        )}
        {service.provider && (
          <div className="flex items-center gap-2 mt-3 text-sm text-gray">
            Profissional: <b className="text-ink">{service.provider.full_name}</b>
            <span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 fill-primary text-primary" /> {providerReputation(service.provider.rating, service.provider.jobs_done).label}</span>
          </div>
        )}
      </div>

      {/* Selo Fix — deixa explícito que este serviço não movimentou dinheiro */}
      {service.no_charge && (
        <div className="flex items-start gap-2 rounded-2xl bg-primary/10 text-ink px-4 py-3 text-sm">
          <BadgeCheck className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <b>Serviço de cortesia.</b> Este atendimento correu sem cobrança: nada foi
            debitado de você.
          </span>
        </div>
      )}

      {/* Orçamento — aguardando o profissional enviar o valor */}
      {awaitingQuote && (
        <div className="flex items-start gap-2 rounded-2xl bg-info/5 text-info px-4 py-3 text-sm">
          <MessageSquare className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <b>Orçamento em andamento.</b> Combine a visita técnica pelo chat abaixo. O profissional enviará o valor —
            quando chegar, você poderá pagar aqui.
          </span>
        </div>
      )}

      {semAlcance && awaiting && proposals.length === 0 && (
        <div className="flex items-start gap-2 rounded-2xl bg-warning/10 text-ink px-4 py-3 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-warning" />
          <span>
            <b>Nenhum profissional dessa categoria foi alcançado agora.</b> Seu pedido
            continua aberto e aparece assim que alguém da região ficar disponível. Se
            preferir, edite o pedido no lápis acima — mudar a categoria costuma resolver.
          </span>
        </div>
      )}

      {/* Propostas recebidas — escolha o profissional */}
      {awaiting && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-semibold text-ink">
              Propostas recebidas {proposals.length > 1 && <span className="text-gray-light">({proposals.length})</span>}
            </h2>
            <span className="text-sm text-gray-light">
              {propostasVisiveis.length === proposals.length
                ? `${proposals.length} proposta(s)`
                : `${propostasVisiveis.length} de ${proposals.length}`}
            </span>
          </div>

          {/*
            FILTRO das propostas — pedido do dono: "filtrar as propostas só de
            quem tem o selo fixly, ou pela quantidade de serviços prestados".
            Só aparece com mais de uma proposta: com uma só, filtro é ruído.
            Nada é escondido para sempre — "Todas" traz de volta, e o contador
            ao lado diz quantas ficaram de fora.
          */}
          {proposals.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {([
                { key: "todas", label: `Todas (${proposals.length})` },
                { key: "selo", label: `Com Selo Fixly (${comSelo})` },
              ] as { key: FiltroPropostas; label: string }[]).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFiltro(f.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    filtro === f.key
                      ? "border-primary bg-primary/10 text-ink"
                      : "border-black/10 text-gray hover:border-primary/40"
                  }`}
                >
                  {f.key === "selo" && <ShieldCheck className="h-3.5 w-3.5" />}
                  {f.label}
                </button>
              ))}

              {/*
                O "N+ serviços" é um CAMPO, não um botão de valor fixo. Digitar
                no número já liga o filtro: obrigar a digitar e depois clicar
                faria a lista mudar de tamanho sem nada acontecer na tela, que é
                exatamente o tipo de silêncio que faz a pessoa achar que quebrou.
              */}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  filtro === "experientes"
                    ? "border-primary bg-primary/10 text-ink"
                    : "border-black/10 text-gray hover:border-primary/40"
                }`}
              >
                <BadgeCheck className="h-3.5 w-3.5 shrink-0" />
                <input
                  type="number"
                  min={1}
                  value={minServicos}
                  aria-label="Mínimo de serviços já executados"
                  onChange={(e) => {
                    const n = Math.max(1, Number(e.target.value) || 1);
                    setMinServicos(n);
                    setFiltro("experientes");
                  }}
                  className="w-11 bg-transparent text-center outline-none font-semibold"
                />
                <button type="button" onClick={() => setFiltro("experientes")}>
                  + serviços ({experientes})
                </button>
              </span>
            </div>
          )}
          {acceptErr && <p className="text-sm text-danger bg-danger/5 rounded-lg px-4 py-3 mb-3">{acceptErr}</p>}
          {express && proposals.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl bg-danger/5 text-ink px-4 py-3 text-sm mb-3">
              <ZapIcon className="h-4 w-4 shrink-0 mt-0.5 text-danger" />
              <span>
                <b>Este pedido é EXPRESS.</b> Ao aceitar uma proposta, o profissional sai
                <b> agora</b> para o seu endereço. Só aceite se puder receber já.
              </span>
            </div>
          )}
          {proposals.length === 0 ? (
            <div className="bg-white rounded-2xl border border-black/5 p-8 text-center text-gray">
              {service.target_provider_id
                ? "Pedido enviado direto para o profissional que você escolheu. Assim que ele mandar o valor, você poderá negociar e conversar por aqui — esta página se atualiza sozinha."
                : "Aguardando os profissionais enviarem propostas — esta página se atualiza sozinha."}
            </div>
          ) : propostasVisiveis.length === 0 ? (
            <div className="bg-white rounded-2xl border border-black/5 p-8 text-center text-gray">
              Nenhuma das {proposals.length} propostas atende a esse filtro.{" "}
              <button onClick={() => setFiltro("todas")} className="font-semibold text-primary-dark hover:underline">
                Ver todas
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {propostasVisiveis.map((p) => {
                const rep = providerReputation(p.provider?.rating, p.provider?.jobs_done, p.provider?.seal_active);
                const elite = rep.elite;
                const frete = Number(p.travel_fee ?? 0) || 0;
                const totalProposta = p.price + frete;
                const rodadas = p.counter_rounds ?? 0;
                const podeContrapor = rodadasRestantes(rodadas) > 0;
                return (
                  <div key={p.id} className="bg-white rounded-2xl border border-black/5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {avatarUrl(p.provider?.avatar_path) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={avatarUrl(p.provider?.avatar_path)!} alt={p.provider?.full_name ?? ""} className="h-11 w-11 rounded-xl object-cover shrink-0" />
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-canvas text-ink shrink-0">
                            <CategoryIcon slug={p.provider?.category?.slug} className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-semibold text-ink truncate">{p.provider?.full_name ?? "Profissional"}</p>
                            {elite && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-success bg-success/10 px-1.5 py-0.5 rounded-full">
                                <ShieldCheck className="h-3 w-3" /> Selo
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-gray mt-0.5">
                            <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-primary text-primary" /> {rep.label}</span>
                            <span className="inline-flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5" /> {p.provider?.jobs_done ?? 0} serviços</span>
                            {p.eta_minutes && <span>~{p.eta_minutes} min</span>}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-lg font-bold text-ink">{brl(totalProposta)}</p>
                        {frete > 0 && (
                          /* Só propostas ANTIGAS ainda têm frete (0039 acabou
                             com a cobrança separada). Continua visível aqui
                             porque o valor foi combinado assim e some sozinho
                             conforme essas propostas se fecham. */
                          <p className="text-[11px] text-gray-light">
                            {brl(p.price)} + {brl(frete)} de deslocamento
                          </p>
                        )}
                        {(p.advance_pct ?? 0) > 0 && (
                          <p className="text-[11px] text-gray-light">pede {p.advance_pct}% adiantado</p>
                        )}
                      </div>
                    </div>

                    {rodadas > 0 && (
                      <p className="mt-3 text-[11px] text-gray-light">{rotuloDaNegociacao(rodadas)}</p>
                    )}

                    {/* Negociação — vai e volta entre os dois lados (com FIM: 0036) */}
                    {p.counter_status === "pendente" && p.counter_by === currentUserId ? (
                      <p className="mt-3 text-xs text-info bg-info/5 rounded-lg px-3 py-2">
                        Contra-proposta de <b>{brl(p.counter_price ?? 0)}</b> enviada — aguardando o profissional.
                      </p>
                    ) : p.counter_status === "pendente" ? (
                      <div className="mt-3 rounded-xl bg-info/5 border border-info/20 px-3 py-2.5">
                        <p className="text-sm text-ink">
                          O profissional respondeu com <b>{brl(p.counter_price ?? 0)}</b>
                        </p>
                        <div className="flex flex-wrap items-center gap-3 mt-2">
                          <Button size="sm" loading={busy} onClick={() => answerCounter(p, true)}>
                            Aceitar {brl(p.counter_price ?? 0)}
                          </Button>
                          {podeContrapor ? (
                            <button
                              onClick={() => { setCounterFor(p.id); setCounterValue(String(Math.round(((p.counter_price ?? 0) + p.price) / 2))); }}
                              className="text-sm font-medium text-primary-dark hover:underline"
                            >
                              Fazer outra proposta
                            </button>
                          ) : (
                            /* último valor é sempre do profissional: aqui só
                               resta aceitar ou recusar (ver lib/negotiation) */
                            <span className="text-xs text-gray-light">Último valor — aceite ou recuse.</span>
                          )}
                          <button onClick={() => answerCounter(p, false)} disabled={busy} className="text-sm text-gray hover:text-danger">
                            Recusar
                          </button>
                        </div>
                        {counterFor === p.id && (
                          <div className="flex items-end gap-2 mt-3">
                            <div className="flex-1">
                              <label className="text-xs text-gray-light">Seu novo valor (R$)</label>
                              <input type="number" value={counterValue} onChange={(e) => setCounterValue(e.target.value)} className="w-full h-10 rounded-xl border border-black/10 px-3 mt-1 outline-none focus:border-primary text-sm" />
                            </div>
                            <Button size="sm" loading={busy} onClick={() => sendCounter(p)}>Enviar</Button>
                            <button onClick={() => setCounterFor(null)} className="text-xs text-gray hover:text-ink h-10">cancelar</button>
                          </div>
                        )}
                      </div>
                    ) : p.counter_status === "recusada" ? (
                      <p className="mt-3 text-xs text-gray-light">O profissional recusou sua contra-proposta; vale {brl(p.price)}.</p>
                    ) : p.counter_status === "aceita" ? (
                      <p className="mt-3 text-xs text-success">Contra-proposta aceita — novo valor {brl(p.price)}.</p>
                    ) : counterFor === p.id ? (
                      <div className="mt-3 flex items-end gap-2">
                        <div className="flex-1">
                          <label className="text-xs text-gray-light">Sua contra-proposta (R$)</label>
                          <input type="number" value={counterValue} onChange={(e) => setCounterValue(e.target.value)} placeholder={String(Math.round(p.price * 0.9))} className="w-full h-10 rounded-xl border border-black/10 px-3 mt-1 outline-none focus:border-primary text-sm" />
                        </div>
                        <Button size="sm" loading={busy} onClick={() => sendCounter(p)}>Enviar</Button>
                        <button onClick={() => setCounterFor(null)} className="text-xs text-gray hover:text-ink h-10">cancelar</button>
                      </div>
                    ) : null}

                    {/* Fixly 15, pág. 5: no pedido normal são QUATRO ações —
                        ver perfil, negociar, aceitar e marcar data. No celular
                        viram uma grade 2×2 em vez de esmagar numa linha. */}
                    <div className={`gap-2 mt-3 ${!express ? "grid grid-cols-2 sm:flex" : "flex"}`}>
                      {p.provider?.handle && (
                        <Link href={`/p/${p.provider.handle}`} className="flex-1 inline-flex items-center justify-center gap-1 h-10 rounded-xl border border-black/10 text-ink text-sm font-medium hover:bg-black/[0.03]">
                          Ver perfil <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                      {!p.counter_status && podeContrapor && (
                        <button onClick={() => { setCounterFor(p.id); setCounterValue(""); }} className="flex-1 inline-flex items-center justify-center h-10 rounded-xl border border-black/10 text-ink text-sm font-medium hover:bg-black/[0.03]">
                          Negociar
                        </button>
                      )}
                      {!express && p.provider && (
                        <button
                          type="button"
                          onClick={() => setMarcarCom(p.provider!.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-black/10 text-ink text-sm font-medium hover:bg-black/[0.03]"
                        >
                          <CalendarPlus className="h-4 w-4" /> Marcar data
                        </button>
                      )}
                      {/* Com negociação pendente NÃO se fecha o serviço:
                          o valor ainda está em discussão com o profissional. */}
                      {p.counter_status === "pendente" ? (
                        <span className="flex-1 inline-flex items-center justify-center h-10 rounded-xl bg-black/[0.04] text-gray-light text-sm font-medium">
                          Em negociação
                        </span>
                      ) : (
                        <Button className="flex-1" loading={busy} onClick={() => accept(p)}>
                          Aceitar proposta
                        </Button>
                      )}
                    </div>

                    {marcarCom === p.provider?.id && (
                      <AgendaComposer
                        requestId={service.id}
                        conversationId={null}
                        currentUserId={currentUserId}
                        providerId={p.provider.id}
                        onClose={() => setMarcarCom(null)}
                        onSent={() => setChatKey((k) => k + 1)}
                      />
                    )}

                    {/* Conversa com este candidato (um pede, o outro aceita) */}
                    {p.provider && (
                      <ServiceChatBox
                        key={`${p.provider.id}:${chatKey}`}
                        requestId={service.id}
                        providerId={p.provider.id}
                        currentUserId={currentUserId}
                        otherName={p.provider.full_name}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PIX gerado — aguardando o pagamento cair */}
      {toPay && pix && (
        <PixPanel
          requestId={service.id}
          qrCode={pix.code}
          qrCodeBase64={pix.base64}
          expiresAt={pix.expiresAt}
          sandbox={gatewayDeTeste}
          busy={busy}
          erro={payErr}
          onTrocarMetodo={trocarMetodo}
          onSimular={gatewayDeTeste ? simularPagamento : undefined}
        />
      )}

      {/* Pagamento — após escolher o profissional */}
      {toPay && !pix && (
        <div className="bg-white rounded-2xl border border-black/5 p-5">
          <h2 className="font-semibold text-ink mb-1">Pagamento protegido</h2>
          <p className="text-sm text-gray-light mb-4">Você paga agora; o profissional só recebe após sua aprovação.</p>

          <div className={`grid grid-cols-2 ${carteirasAtivas ? "sm:grid-cols-4" : ""} gap-2 mb-4`}>
            {(carteirasAtivas ? [...METHODS, ...CARTEIRAS] : METHODS).map(({ key, label, Icon }) => {
              const semNoAparelho = ehCarteira(key) && carteiras !== null && !carteiras[key];
              return (
                <button
                  key={key}
                  onClick={() => setMethod(key)}
                  disabled={semNoAparelho}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border p-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    method === key ? "border-primary bg-primary/10 text-ink" : "border-black/10 text-gray"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4" /> {label}
                  </span>
                  {semNoAparelho && (
                    <span className="text-[10px] font-normal text-gray-light">
                      Indisponível neste aparelho
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {(() => {
            /* `final_price` já inclui o frete; a comissão só vale para o
               serviço, então os dois entram separados — senão o extrato na
               tela mostraria uma taxa que o servidor não cobra. */
            const freteSvc = Number(service.travel_fee ?? 0) || 0;
            const servicoSvc = Math.max((service.final_price ?? val) - freteSvc, 0);
            const bd = paymentBreakdown(servicoSvc, method, service.advance_pct ?? 0, freteSvc);
            return (
              <div className="rounded-xl bg-canvas p-4 text-sm space-y-1.5 mb-4">
                <Row label="Profissional" value={service.provider?.full_name ?? "—"} />
                <Row label="Valor do serviço" value={brl(bd.serviceAmount)} />
                {bd.travelFee > 0 && (
                  <Row label="Deslocamento" value={`+ ${brl(bd.travelFee)}`} />
                )}
                {bd.surcharge > 0 && (
                  <Row label="Acréscimo do cartão" value={`+ ${brl(bd.surcharge)}`} muted />
                )}
                <div className="border-t border-black/10 my-1" />
                <Row label="Total a pagar" value={brl(bd.amount)} bold />
                <div className="border-t border-black/10 my-1" />
                <Row label="Taxa da plataforma (15%)" value={`- ${brl(bd.platformFee)}`} muted />
                {bd.travelFee > 0 && (
                  /* dizer isto em voz alta evita a pergunta "vocês ficam com
                     parte do meu deslocamento?" — que é justamente o que NÃO acontece */
                  <p className="text-[11px] text-gray-light">
                    A taxa incide só sobre o serviço. O deslocamento vai inteiro para o profissional.
                  </p>
                )}
                {bd.advancePct > 0 && (
                  <>
                    <Row label={`Taxa de adiantamento (${bd.advancePct}%)`} value={`- ${brl(bd.advanceFee)}`} muted />
                    <Row label="Prestador recebe ao contratar" value={brl(bd.providerUpfront)} />
                    <Row label="Prestador recebe ao aprovar" value={brl(bd.providerOnApproval)} />
                  </>
                )}
                <Row label="Prestador recebe (total)" value={brl(bd.providerNet)} />
                {bd.surcharge > 0 && (
                  <p className="text-[11px] text-gray-light pt-1">
                    No Pix o total seria {brl(bd.serviceAmount + bd.travelFee)}. O acréscimo é a tarifa da
                    operadora do cartão — o profissional recebe o mesmo nos dois meios.
                  </p>
                )}
              </div>
            );
          })()}

          <ResumoContratacao
            urgente={!!service.urgent}
            garantia={!!service.provider?.seal_active && Number(service.provider?.rating ?? 0) >= 4.5}
            adiantamentoPct={service.advance_pct ?? 0}
          />

          {payErr && <p className="text-sm text-danger mb-3">{payErr}</p>}

          {method === "pix" ? (
            <Button fullWidth size="lg" loading={busy} onClick={() => pay()}>
              <Lock className="h-4 w-4" /> Pagar {brl(service.final_price ?? val)} com Pix
            </Button>
          ) : method === "cartao" ? (
            <CardForm amount={chargedTotal(service.final_price ?? val, method)} busy={busy} onPay={(card) => pay(card)} />
          ) : ehCarteira(method) && carteiras && !carteiras[method] ? (
            <p className="text-sm text-gray text-center">
              {method === "apple_pay" ? "Apple Pay" : "Google Pay"} não está disponível neste aparelho.
            </p>
          ) : ehCarteira(method) ? (
            <WalletPayButton
              key={method}
              carteira={method}
              requestId={service.id}
              total={chargedTotal(service.final_price ?? val, method)}
              descricao={service.category?.name ?? "Serviço Fixly"}
              criarCobranca={async () => {
                const res = await processPayment(service.id, method);
                return { clientSecret: res.clientSecret, error: res.error };
              }}
              onPago={() => router.refresh()}
            />
          ) : null}

          {/* SELO FIX — só aparece com selo nos dois lados (o servidor reconfere) */}
          {canSkipPayment && (
            <div className="mt-4 pt-4 border-t border-dashed border-black/10">
              <button
                onClick={skip}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl border border-black/10 text-sm font-medium text-gray hover:text-ink hover:bg-black/[0.03] transition disabled:opacity-50"
              >
                <BadgeCheck className="h-4 w-4 shrink-0" />
                Seguir sem cobrança
              </button>
              <p className="text-[11px] text-gray-light text-center mt-2">
                Atendimento de cortesia: nada é cobrado de você.
              </p>
            </div>
          )}
        </div>
      )}

      {/*
        MAPA: só no EXPRESS (Fixly 13, pág. 4) — *"após o pagamento, acho que o
        mapa e onde está escrito a caminho, dá para deixar apenas para o
        express"*.

        Num serviço marcado para o fim de semana, o mapa mostrando o
        profissional "a caminho" na terça-feira não é um detalhe cosmético: é
        uma informação errada, e o cliente fica esperando alguém que não
        combinou de ir hoje. Rastreio existe para quem contratou "agora".
      */}
      {express && inProgress && service.status !== "aceito" && (
        <div>
          <div className="mb-3">
            <ExpressEtapas
              status={service.status}
              acceptedAt={service.accepted_at ?? null}
              departedAt={service.departed_at ?? null}
              startedAt={service.started_at ?? null}
              doneAt={service.provider_done_at}
            />
          </div>
          <RouteMap
            target={dest}
            targetKind="home"
            origin={origin}
            mover={aoVivo}
            moverKind="wrench"
            requestGps
            showRoute={!!(aoVivo ?? origin)}
            height={260}
          />
          {service.status === "a_caminho" && (
            <p className="text-xs text-gray-light mt-1.5">
              {aoVivo
                ? `Posição do profissional ao vivo · atualizada às ${new Date(aoVivo.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
                : "A posição ao vivo aparece quando o profissional estiver com o app aberto a caminho."}
            </p>
          )}
        </div>
      )}

      {/* Chat do serviço */}
      {conversationId && (
        <div>
          <Button variant="outline" fullWidth onClick={() => setShowChat((v) => !v)}>
            <MessageSquare className="h-4 w-4" /> {showChat ? "Ocultar conversa" : "Conversar com o profissional"}
            {!showChat && <UnreadBadge conversationId={conversationId} currentUserId={currentUserId} className="ml-1" />}
          </Button>
          {showChat && (
            <div className="mt-3">
              <ConversationThread
                conversationId={conversationId}
                currentUserId={currentUserId}
                height={380}
                agenda={{ requestId: service.id, souPrestador: false, providerId: service.provider_id ?? undefined }}
              />
            </div>
          )}
        </div>
      )}

      {/* Aprovar o adiantamento (se o profissional pediu) */}
      {["a_caminho", "em_andamento"].includes(service.status) && (service.advance_pct ?? 0) > 0 && !service.advance_approved && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5 p-5">
          <p className="font-semibold text-ink">Liberar adiantamento?</p>
          <p className="text-sm text-gray mt-1">
            O profissional pediu <b>{service.advance_pct}%</b> adiantado
            {service.payment?.advance_amount ? <> (<b>{brl(service.payment.advance_amount)}</b>)</> : null}. Você pode liberar
            essa parte agora para ele começar; o restante fica retido até você aprovar a conclusão.
          </p>
          <Button className="mt-3" loading={busy} onClick={doApproveAdvance}>Aprovar adiantamento</Button>
        </div>
      )}
      {["a_caminho", "em_andamento"].includes(service.status) && service.advance_approved && (service.advance_pct ?? 0) > 0 && (
        <p className="flex items-center gap-1.5 text-sm text-success"><CheckCircle2 className="h-4 w-4" /> Adiantamento de {service.advance_pct}% liberado.</p>
      )}

      {/* Aprovar */}
      {["a_caminho", "em_andamento"].includes(service.status) && (
        <div className="flex items-center gap-2 rounded-xl bg-success/5 text-success px-4 py-3 text-sm">
          <Lock className="h-4 w-4 shrink-0" /> Pagamento protegido — o profissional só recebe após sua aprovação.
        </div>
      )}
      {/* O profissional sinalizou que terminou: falta a sua aprovação */}
      {canApprove && service.provider_done_at && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5 p-5">
          <p className="font-semibold text-ink">O profissional concluiu o serviço</p>
          <p className="text-sm text-gray mt-1">
            Confira se está tudo certo e aprove para liberar o pagamento. Se algo ficou pendente,
            fale com ele pelo chat antes de aprovar.
          </p>
          {prazoAprovar && (
            <p className="text-sm text-ink mt-2">
              Responda até <b>{prazoAprovar}</b>. Sem resposta, o serviço é aprovado
              {service.no_charge ? "" : " e o pagamento é liberado"}.
            </p>
          )}
        </div>
      )}
      {/*
        APROVAR SÓ DEPOIS DO "SERVIÇO CONCLUÍDO" (Fixly 14, pág. 7).
        Antes o botão aparecia durante todo o andamento — dava para liberar o
        dinheiro com o profissional ainda a caminho, sem ele ter dito que
        acabou. Agora a ordem é a do mundo real: ele termina, você confere.
        O servidor (`approveService`) confere a mesma coisa.
      */}
      {canApprove && !service.provider_done_at && (
        <p className="text-sm text-gray bg-canvas rounded-xl px-4 py-3">
          Quando o profissional marcar o serviço como concluído, você confere e aprova aqui.
        </p>
      )}
      {canApprove && service.provider_done_at && (
        <>
          {approveErr && <p className="text-sm text-danger">{approveErr}</p>}
          <Button fullWidth size="lg" loading={busy} onClick={approve}>
            <CheckCircle2 className="h-5 w-5" /> Aprovar serviço e liberar pagamento
          </Button>
        </>
      )}

      {/* Extrato (só ao final) */}
      {done && (
        <div className="bg-white rounded-2xl border border-black/5 p-5">
          <h2 className="font-semibold text-ink mb-3">Extrato do serviço</h2>
          <div className="rounded-xl bg-canvas p-4 text-sm space-y-1.5">
            <Row label="Valor do serviço" value={brl(service.payment?.amount ?? val)} />
            <Row label="Taxa da plataforma (15%)" value={`- ${brl(service.payment?.fee ?? 0)}`} muted />
            <Row label="Tarifa do pagamento" value={`- ${brl(service.payment?.gateway_fee ?? 0)}`} muted />
            {(service.payment?.advance_pct ?? 0) > 0 && (
              <Row label={`Taxa de adiantamento (${service.payment?.advance_pct}%)`} value={`- ${brl(service.payment?.advance_fee ?? 0)}`} muted />
            )}
            <div className="border-t border-black/10 my-1" />
            <Row label="Recebido pelo profissional" value={brl(service.payment?.provider_net ?? 0)} />
            <div className="border-t border-black/10 my-1" />
            <Row label="Total pago" value={brl(service.payment?.amount ?? val)} bold />
          </div>

          <div className="mt-5">
            <p className="text-sm font-medium text-ink mb-2">Sua avaliação {!reviewSent && <span className="text-danger">*</span>}</p>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" disabled={reviewSent} onClick={() => setRating(n)}>
                  <Star className={`h-8 w-8 ${n <= rating ? "fill-primary text-primary" : "text-black/15"}`} />
                </button>
              ))}
            </div>
            {reviewSent ? (
              <p className="mt-3 text-sm text-gray bg-canvas rounded-xl px-4 py-3">“{comment}”</p>
            ) : (
              <div className="mt-3">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={3}
                  placeholder="Conte como foi o serviço (obrigatório)"
                  className="w-full rounded-xl border border-black/10 px-3 py-2 text-sm outline-none focus:border-primary"
                />
                {reviewErr && <p className="text-xs text-danger mt-1">{reviewErr}</p>}
                <div className="mt-2 flex items-center justify-between gap-3">
                  <Button size="sm" loading={busy} onClick={submitReview}>
                    Enviar avaliação
                  </Button>
                  {service.provider_id && service.provider && (
                    <ReportButton
                      targetId={service.provider_id}
                      targetName={service.provider.full_name}
                      requestId={service.id}
                      label="Algo grave aconteceu? Denunciar"
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/*
        ADICIONAL DE SERVIÇOS (Fixly 12) — o dono pediu "depois que está feito o
        serviço, colocar a opção de adicional de serviços", e escolheu a leitura
        (ii): é o CLIENTE aproveitando que aquele profissional já é conhecido
        para pedir outra coisa.

        Por isso não é cobrança extra em cima do serviço fechado — seria mexer
        em escrow, comissão e estorno de um pagamento já liberado. É um atalho
        que abre um pedido NOVO já direcionado a ele: preço próprio, aceite
        próprio, pagamento próprio. O serviço concluído continua concluído.
      */}
      {/*
        SÓ DEPOIS DO PAGAMENTO (Fixly 13, pág. 3): *"deixar o precisa de mais
        alguma coisa, apenas na parte após o pagamento"*.

        Antes ele aparecia em `inProgress`, que inclui `aceito` — ou seja,
        LOGO ABAIXO do botão "Pagar com Pix", na tela em que o cliente ainda
        não pagou o primeiro serviço. Convidar para um segundo pedido ali
        disputa com a única ação que importa naquele momento e ainda sugere
        que o serviço já está resolvido.

        `isPaid` (a_caminho/em_andamento) e `done` são exatamente "o dinheiro
        já entrou" — que é onde o convite faz sentido.
      */}
      {(done || isPaid) && service.provider_id && service.provider && (
        <div className="rounded-2xl border border-black/5 bg-white p-5">
          <h3 className="font-semibold text-ink">Precisa de mais alguma coisa?</h3>
          <p className="text-sm text-gray mt-0.5">
            Peça outro serviço para {service.provider.full_name.split(" ")[0]} sem procurar de
            novo. Ele recebe o pedido direto, com valor e prazo à parte deste.
          </p>
          <Link
            href={`/app/contratante/solicitar?prestador=${service.provider_id}&modo=orcamento`}
            className="inline-flex items-center gap-1.5 mt-3 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-ink hover:brightness-95 transition"
          >
            <Plus className="h-4 w-4" /> Pedir outro serviço
          </Link>
        </div>
      )}

      {/* Cancelar / denunciar */}
      <div className="flex flex-col items-center gap-2 pt-1">
        {canCancel && (
          <button onClick={() => setShowCancel(true)} className="text-sm text-gray hover:text-danger transition">
            Cancelar {isPaid ? "serviço" : "pedido"}
          </button>
        )}
        {service.provider_id && service.provider && (
          <ReportButton
            targetId={service.provider_id}
            targetName={service.provider.full_name}
            requestId={service.id}
            label="Denunciar este profissional"
          />
        )}
      </div>
      {/* A caixa mostra a CONTA da política antes de confirmar — ver
          CancelServiceDialog e lib/cancellation.ts. */}
      <CancelServiceDialog
        open={showCancel}
        requestId={service.id}
        isPaid={isPaid || !!service.payment}
        temProfissional={!!service.provider_id}
        onClose={() => setShowCancel(false)}
      />
    </div>
  );
}

function Row({ label, value, muted, bold }: { label: string; value: string; muted?: boolean; bold?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className={muted ? "text-gray-light" : "text-gray"}>{label}</span>
      <span className={bold ? "font-bold text-ink" : muted ? "text-gray-light" : "text-ink font-medium"}>{value}</span>
    </div>
  );
}
