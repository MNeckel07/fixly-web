import Link from "next/link";
import { redirect } from "next/navigation";
import { Send } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { signRequestPhotoMap } from "@/lib/uploads";
import { haversineKm } from "@/lib/pricing";
import { RequestCard } from "@/components/prestador/RequestCard";
import { AutoRefresh } from "@/components/ui/AutoRefresh";
import { Abas, ABAS_PRESTADOR } from "@/components/agenda/Abas";

export const dynamic = "force-dynamic";

/**
 * Aba "Propostas enviadas" de Trabalho (Fixly 15, pág. 3: "trabalhos atuais,
 * ao lado propostas enviadas, daí calendário; não precisa do ganhos, que o
 * ganho já está lá em cima"). Antes as propostas ficavam embaixo do serviço em
 * execução, na mesma tela — misturava o que estou fazendo com o que espero.
 */
export default async function PropostasEnviadasPage() {
  const supabase = await createClient();
  const { profile } = await getProfile();
  if (!profile) redirect("/login");

  /**
   * PROPOSTAS ENVIADAS TAMBÉM SÃO TRABALHO (Fixly 13, pág. 3).
   *
   * *"Deixar os pedidos que foram enviadas propostas, que já foram aceitos e os
   * que já foram pagos e iniciados na aba trabalho."*
   *
   * A partir daqui, **Pedidos é a caixa de entrada** (só o que ainda não
   * respondi) e **Trabalho é tudo em que já me envolvi** — da proposta em
   * negociação ao serviço em execução. A negociação vem junto: é o mesmo
   * `RequestCard` da outra aba, sem nenhuma mudança de comportamento.
   *
   * ⚠️ E AQUI NÃO SE REPETEM OS FILTROS DE VITRINE.
   * A tela de Pedidos descarta pedido fora do raio, fora das categorias dele e
   * de cliente sem selo. Aqueles filtros respondem "o que EU OFEREÇO a este
   * profissional" — não têm o que opinar sobre uma proposta que ele já mandou.
   * Se ele propôs, é dele, e some da tela dele seria perder a negociação no
   * meio. Por isso a consulta aqui parte das PROPOSTAS, não do raio.
   */
  const { data: minhasPropostas } = await supabase
    .from("proposals")
    .select("id, request_id, price, eta_minutes, advance_pct, travel_fee, counter_price, counter_status, counter_by, counter_rounds")
    .eq("provider_id", profile!.id)
    .eq("status", "enviada");

  const idsComProposta = (minhasPropostas ?? []).map((p: any) => p.request_id as string);
  let emNegociacao: any[] = [];
  if (idsComProposta.length > 0) {
    const { data: abertos } = await supabase
      .from("service_requests")
      .select(
        "id, description, material, urgent, address, estimated_price, estimated_min, estimated_max, lat, lng, photos, target_provider_id, created_at, category:service_categories(name, slug), client:profiles!service_requests_client_id_fkey(full_name, city)",
      )
      .in("id", idsComProposta)
      .in("status", ["buscando", "proposta_enviada"])
      .order("created_at", { ascending: false });

    const propostaDoPedido = new Map<string, any>(
      (minhasPropostas ?? []).map((p: any) => [p.request_id as string, p]),
    );

    emNegociacao = (abertos ?? []).map((r: any) => {
      const cliente = Array.isArray(r.client) ? r.client[0] : r.client;
      const p = propostaDoPedido.get(r.id);
      return {
        id: r.id,
        description: r.description,
        material: r.material ?? null,
        urgent: r.urgent,
        area: r.address || cliente?.city || null,
        estimated_price: r.estimated_price,
        estimated_min: r.estimated_min,
        estimated_max: r.estimated_max,
        lat: r.lat,
        lng: r.lng,
        distanceKm:
          profile!.lat && profile!.lng && r.lat && r.lng
            ? haversineKm({ lat: profile!.lat, lng: profile!.lng }, { lat: r.lat, lng: r.lng })
            : null,
        direct: r.target_provider_id === profile!.id,
        photos: (r.photos as string[] | null) ?? [],
        category: Array.isArray(r.category) ? r.category[0] : r.category,
        client: cliente,
        myProposal: {
          id: p.id,
          price: p.price,
          eta: p.eta_minutes,
          advance_pct: p.advance_pct ?? 0,
          travel_fee: Number(p.travel_fee ?? 0),
          counter_price: p.counter_price,
          counter_status: p.counter_status,
          counter_by: p.counter_by,
          counter_rounds: Number(p.counter_rounds ?? 0),
        },
      };
    });

    // fotos do bucket privado, assinadas como na outra aba
    const mapa = await signRequestPhotoMap(supabase, emNegociacao.flatMap((r) => r.photos));
    for (const r of emNegociacao) r.photos = r.photos.map((f: string) => mapa[f]).filter(Boolean);
  }

  return (
    <div className="space-y-4">
      <Abas itens={ABAS_PRESTADOR} ativa="/app/prestador/trabalho/propostas" />
      <AutoRefresh seconds={20} />
      {emNegociacao.length === 0 ? (
        <div className="max-w-lg mx-auto bg-white rounded-2xl border border-black/5 p-10 text-center">
          <Send className="h-9 w-9 text-gray-light mx-auto mb-2" strokeWidth={1.5} />
          <p className="text-ink font-medium">Nenhuma proposta aguardando</p>
          <Link href="/app/prestador" className="inline-block mt-3 text-sm font-semibold text-primary-dark hover:underline">
            Ver pedidos
          </Link>
        </div>
      ) : (
        <div className="max-w-lg mx-auto space-y-3">
          <p className="text-sm text-gray-light text-right">{emNegociacao.length} aguardando o cliente</p>
          {emNegociacao.map((r) => (
            <RequestCard key={r.id} r={r} defaultAdvancePct={profile!.advance_pct ?? 0} currentUserId={profile!.id} />
          ))}
        </div>
      )}
    </div>
  );
}
