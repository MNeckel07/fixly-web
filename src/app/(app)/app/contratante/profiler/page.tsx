import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { ProfilerTabs } from "@/components/profiler/ProfilerTabs";
import { carregarDiretorio, filtroDaUrl } from "@/lib/profilerDirectory";

export const dynamic = "force-dynamic";

/**
 * Diretório do Profiler (logado). O carregamento é o mesmo da página aberta
 * `/profissionais` — ver `lib/profilerDirectory.ts` (filtro por região,
 * distância calculada no servidor, miniaturas com destaques primeiro).
 */
export default async function ProfilerPage({
  searchParams,
}: {
  searchParams: Promise<{ cidade?: string; perto?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { userId, profile } = await getProfile();
  if (!userId) redirect("/login");

  const filtro = filtroDaUrl(sp);
  const { providers, miniaturas, cidades } = await carregarDiretorio(supabase, filtro);

  const { data: follows } = await supabase.from("follows").select("following_id").eq("follower_id", userId);
  const followingIds = (follows ?? []).map((f: any) => f.following_id);

  let feed: any[] = [];
  if (followingIds.length) {
    const { data: posts } = await supabase
      .from("portfolio_items")
      .select("id, image_path, poster_path, media_type, caption, created_at, provider:profiles!portfolio_items_provider_id_fkey(full_name, handle)")
      .in("provider_id", followingIds)
      .order("created_at", { ascending: false })
      .limit(30);
    feed = (posts ?? []).map((p: any) => ({
      ...p,
      provider: Array.isArray(p.provider) ? p.provider[0] : p.provider,
    }));
  }

  const publicUrlBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/`;
  const localCadastro = profile?.lat && profile?.lng ? { lat: profile.lat, lng: profile.lng } : null;

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-ink mb-1">Pesquisar Profiler</h1>
      <p className="text-gray mb-5">Veja os profissionais, siga quem gostar e acompanhe os trabalhos no seu feed.</p>
      <ProfilerTabs
        providers={providers}
        currentUserId={userId}
        followingIds={followingIds}
        feed={feed}
        publicUrlBase={publicUrlBase}
        miniaturas={miniaturas}
        cidades={cidades}
        filtro={filtro.tipo === "perto" ? { tipo: "perto" } : filtro}
        localCadastro={localCadastro}
      />
    </div>
  );
}
