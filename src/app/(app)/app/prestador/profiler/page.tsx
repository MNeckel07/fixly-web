import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, Eye } from "lucide-react";
import { Abas, ABAS_PROFILER } from "@/components/agenda/Abas";
import { AvaliacoesSoLeitura } from "@/components/profiler/AvaliacoesSoLeitura";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { ProfilerEditor } from "@/components/prestador/ProfilerEditor";
import { providerReputation } from "@/lib/reputation";
import { walletDisponivel } from "@/lib/wallet";
import { meusTrofeus } from "@/lib/trofeusServidor";
import { AtalhoConquistas } from "@/components/trofeus/AtalhoConquistas";

export const dynamic = "force-dynamic";

export default async function MeuProfilerPage() {
  const supabase = await createClient();
  const { profile } = await getProfile();
  if (!profile) redirect("/login");

  const rep = providerReputation(profile.rating, profile.jobs_done, (profile as any).seal_active);

  const publicUrlBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/`;

  const { data: items } = await supabase
    .from("portfolio_items")
    .select("id, image_path, poster_path, caption, media_type, featured")
    .eq("provider_id", profile.id)
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false });

  // Serviços que ELE cadastrou (multi) — é entre estes que escolhe o do cartão.
  const { data: pcs } = await supabase
    .from("provider_categories")
    .select("category:service_categories(id, name, slug)")
    .eq("provider_id", profile.id);
  const myCats = (pcs ?? [])
    .map((r: any) => (Array.isArray(r.category) ? r.category[0] : r.category))
    .filter(Boolean);
  if (profile.category_id && !myCats.some((c: any) => c.id === profile.category_id)) {
    const { data: primary } = await supabase
      .from("service_categories")
      .select("id, name, slug")
      .eq("id", profile.category_id)
      .maybeSingle();
    if (primary) myCats.unshift(primary);
  }
  myCats.sort((a: any, b: any) => a.name.localeCompare(b.name, "pt-BR"));

  // empresa dele (Fixly 15, pág. 6: "tá difícil encontrar a parte da empreiteira")
  const { data: empresa } = await supabase
    .from("empreiteiros")
    .select("company_name, handle")
    .eq("owner_id", profile.id)
    .maybeSingle();

  // avaliações como aparecem no perfil público — só para ver (Fixly 15, pág. 2)
  const { data: avals } = await supabase
    .from("service_requests")
    .select("id, rating, review, created_at, category:service_categories(name), client:profiles!service_requests_client_id_fkey(full_name)")
    .eq("provider_id", profile.id)
    .not("rating", "is", null)
    .eq("review_hidden", false)
    .order("created_at", { ascending: false })
    .limit(10);
  const avaliacoes = (avals ?? []).map((a: any) => ({
    id: a.id as string,
    rating: Number(a.rating ?? 0),
    review: (a.review as string | null) ?? null,
    created_at: a.created_at as string,
    category: (Array.isArray(a.category) ? a.category[0] : a.category)?.name ?? null,
    clientName: (Array.isArray(a.client) ? a.client[0] : a.client)?.full_name ?? null,
  }));

  const handle = (profile as any).handle as string | null;
  const { ganhos: trofeus } = await meusTrofeus(supabase);

  return (
    <div className="space-y-8">
      <div>
        <div className="max-w-2xl mx-auto mb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-ink">Meu Profiler</h1>
            <p className="text-gray">Seu portfólio público — divulgue e leve clientes até você.</p>
          </div>
          {/* Fixly 15, pág. 2: "botão de ver meu perfil público aqui em cima em
              vez de lá de baixo" — e a empresa ao lado, que vivia escondida no
              fim do Perfil. */}
          <div className="flex flex-wrap gap-2 shrink-0">
            {handle && (
              <Link
                href={`/p/${handle}`}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-ink text-white text-sm font-semibold hover:opacity-90"
              >
                <Eye className="h-4 w-4" /> Ver perfil público
              </Link>
            )}
            <Link
              href="/app/prestador/empreiteiro"
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-black/10 bg-white text-ink text-sm font-semibold hover:bg-black/[0.03]"
            >
              <Building2 className="h-4 w-4" /> {empresa ? "Minha empresa" : "Sou empreiteiro"}
            </Link>
          </div>
        </div>
        <div className="max-w-2xl mx-auto">
          <Abas itens={ABAS_PROFILER} ativa="/app/prestador/profiler" />
        </div>
        <div className="max-w-2xl mx-auto mb-4">
          <AtalhoConquistas ganhos={trofeus.map((t) => t.trofeu_id)} />
        </div>
        <ProfilerEditor
          providerId={profile.id}
          initial={{
            handle: (profile as any).handle ?? "",
            headline: (profile as any).headline ?? "",
            bio: profile.bio ?? "",
            avatar_path: (profile as any).avatar_path ?? null,
            advance_pct: (profile as any).advance_pct ?? 0,
            card_category_id: (profile as any).card_category_id ?? null,
            card_headline: (profile as any).card_headline ?? "",
          }}
          items={(items as any) ?? []}
          categories={myCats as any}
          publicUrlBase={publicUrlBase}
          avatarUrlBase={`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/`}
          wallet={walletDisponivel()}
          providerName={profile.full_name}
          ratingLabel={rep.label}
          jobsDone={profile.jobs_done ?? 0}
          elite={rep.elite}
          appUrl={process.env.NEXT_PUBLIC_APP_URL ?? "https://fixly.company"}
        />
      </div>

      <AvaliacoesSoLeitura avaliacoes={avaliacoes} rating={profile.rating ?? null} />
    </div>
  );
}
