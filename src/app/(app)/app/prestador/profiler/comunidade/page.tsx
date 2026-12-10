import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { ProfilerTabs } from "@/components/profiler/ProfilerTabs";
import { Abas, ABAS_PROFILER } from "@/components/agenda/Abas";

export const dynamic = "force-dynamic";

/**
 * COMUNIDADE — separada do editor (Fixly 15, pág. 3: "fica muita informação
 * quando já está editando o profiler; teria que ser separado, como se fosse um
 * instagram: se o cara quiser passar um tempo vendo o que a galera está
 * fazendo, ele vai lá").
 */
export default async function ComunidadePage() {
  const supabase = await createClient();
  const { profile } = await getProfile();
  if (!profile) redirect("/login");

  const publicUrlBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/`;

  const { data: others } = await supabase
    .from("profiles")
    .select("id, full_name, handle, rating, jobs_done, bio, city, avatar_path, category:service_categories!profiles_category_id_fkey(name, slug)")
    .eq("role", "prestador")
    .eq("status", "aprovado")
    .neq("id", profile.id)
    .order("rating", { ascending: false });
  const providers = (others ?? []).map((p: any) => ({ ...p, category: Array.isArray(p.category) ? p.category[0] : p.category }));

  const { data: follows } = await supabase.from("follows").select("following_id").eq("follower_id", profile.id);
  const followingIds = (follows ?? []).map((f: any) => f.following_id);

  let feed: any[] = [];
  if (followingIds.length) {
    const { data: posts } = await supabase
      .from("portfolio_items")
      .select("id, image_path, poster_path, media_type, caption, created_at, provider:profiles!portfolio_items_provider_id_fkey(full_name, handle)")
      .in("provider_id", followingIds)
      .order("created_at", { ascending: false })
      .limit(30);
    feed = (posts ?? []).map((p: any) => ({ ...p, provider: Array.isArray(p.provider) ? p.provider[0] : p.provider }));
  }

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-ink">Comunidade</h1>
      <p className="text-gray mb-4">Siga outros profissionais e acompanhe os trabalhos deles.</p>
      <Abas itens={ABAS_PROFILER} ativa="/app/prestador/profiler/comunidade" />
      <ProfilerTabs
        providers={providers}
        currentUserId={profile.id}
        followingIds={followingIds}
        feed={feed}
        publicUrlBase={publicUrlBase}
        showRequestButton={false}
      />
    </div>
  );
}
