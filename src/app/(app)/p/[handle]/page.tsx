import Link from "next/link";
import { notFound } from "next/navigation";
import { Star, ShieldCheck, BadgeCheck, Users, MapPin, Wallet, Building2, Plus, Play, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { CategoryIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { QrCard } from "@/components/profiler/QrCard";
import { FollowButton } from "@/components/profiler/FollowButton";
import { providerReputation } from "@/lib/reputation";
import { walletDisponivel } from "@/lib/wallet";
import { trofeusPublicos } from "@/lib/trofeusServidor";
import { CardPremiacoes } from "@/components/trofeus/CardPremiacoes";

export const dynamic = "force-dynamic";

export default async function ProfilerPublicPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const supabase = await createClient();

  const { data: prov } = await supabase
    .from("profiles")
    .select("id, full_name, handle, headline, bio, city, rating, jobs_done, seal_active, avatar_path, specialties, advance_pct, card_category_id, card_headline, category:service_categories!profiles_category_id_fkey(name, slug)")
    .ilike("handle", handle)
    .eq("role", "prestador")
    .eq("status", "aprovado")
    .maybeSingle();

  if (!prov) notFound();

  const category = Array.isArray(prov.category) ? prov.category[0] : prov.category;

  // TODOS os serviços que ele presta (antes só aparecia a categoria principal —
  // "coloquei vários serviços aqui e só aparece um").
  const { data: pcs } = await supabase
    .from("provider_categories")
    .select("category:service_categories(id, name, slug)")
    .eq("provider_id", prov.id);
  const allCats = (pcs ?? [])
    .map((r: any) => (Array.isArray(r.category) ? r.category[0] : r.category))
    .filter(Boolean) as { id: string; name: string; slug: string }[];
  if (category && !allCats.some((c) => c.slug === category.slug)) {
    allCats.unshift({ id: "primary", name: category.name, slug: category.slug });
  }
  allCats.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  // categoria escolhida por ele para o cartão (cai na principal se não escolheu)
  const cardCat = prov.card_category_id
    ? allCats.find((c) => c.id === prov.card_category_id) ?? null
    : null;
  const rep = providerReputation(prov.rating, prov.jobs_done, prov.seal_active);
  const trofeus = await trofeusPublicos(supabase, prov.id);
  const elite = rep.elite;
  const avatarUrl = prov.avatar_path
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${prov.avatar_path}`
    : null;

  /**
   * AS 8 DO PERFIL (Fixly 14, pág. 4): *"aparecendo 8 fotos, da escolha do
   * cara, daí o buraco da 9ª seria um mais que leva para todas"*. Os
   * destaques que ele marcou vêm primeiro; sem destaque, as mais recentes.
   */
  const { data: items } = await supabase
    .from("portfolio_items")
    .select("id, image_path, poster_path, caption, media_type, featured")
    .eq("provider_id", prov.id)
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false });
  const todosItens = (items ?? []) as any[];
  const NA_GRADE = 8;
  const grade = todosItens.length > NA_GRADE + 1 ? todosItens.slice(0, NA_GRADE) : todosItens;
  const restantes = todosItens.length - grade.length;

  /**
   * EMPRESA VINCULADA (Fixly 14.3, item 4): o profissional que também anuncia
   * a empresa dele (empreiteiros) aparece com o link para a página dela. A RLS
   * de `empreiteiros` só mostra anúncio ATIVO a terceiros.
   */
  const { data: empresa } = await supabase
    .from("empreiteiros")
    .select("company_name, handle")
    .eq("owner_id", prov.id)
    .eq("subscription_active", true)
    .maybeSingle();

  const { count: followers } = await supabase
    .from("follows")
    .select("*", { count: "exact", head: true })
    .eq("following_id", prov.id);

  const { data: reviews } = await supabase.rpc("get_provider_reviews", { p_provider: prov.id, p_limit: 6 });

  const { data: { user } } = await supabase.auth.getUser();
  let following = false;
  if (user) {
    const { data: f } = await supabase.from("follows").select("follower_id").eq("follower_id", user.id).eq("following_id", prov.id).maybeSingle();
    following = !!f;
  }

  const publicUrlBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/`;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://fixly.company";
  const pageUrl = `${appUrl}/p/${prov.handle}`;

  return (
    <div className="min-h-screen bg-canvas overflow-x-hidden">
      {/* topo */}
      <header className="bg-ink text-white">
        <div className="max-w-2xl mx-auto flex items-center justify-between px-4 py-3">
          <Link href="/" aria-label="Fixly">
            <Logo size={22} />
          </Link>
          <Link href="/login" className="text-sm bg-primary text-ink font-semibold rounded-lg px-3 py-1.5">
            Abrir o Fixly
          </Link>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Cabeçalho do profissional */}
        <div className="bg-white rounded-2xl border border-black/5 p-6">
          <div className="flex items-start gap-4">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt={prov.full_name} className="h-16 w-16 rounded-2xl object-cover shrink-0" />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-canvas text-ink shrink-0">
                <CategoryIcon slug={category?.slug} className="h-8 w-8" />
              </div>
            )}
            {/* Fixly 16 (21/12), item 3: só nome e Selo ao lado do ícone; o resto
                desce para a largura toda, alinhado com as etiquetas e a bio */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-ink">{prov.full_name}</h1>
                {elite && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-success bg-success/10 px-2 py-0.5 rounded-full">
                    <ShieldCheck className="h-3 w-3" /> Selo Fixly
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="mt-3">
            <p className="text-gray">{category?.name ?? "Profissional"}</p>
            {prov.headline && <p className="text-sm text-ink mt-1">{prov.headline}</p>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-gray">
              <span className="inline-flex items-center gap-1 whitespace-nowrap"><Star className="h-4 w-4 fill-primary text-primary" /> {rep.label}</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap"><BadgeCheck className="h-4 w-4" /> {prov.jobs_done ?? 0} serviços</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap"><Users className="h-4 w-4" /> {followers ?? 0} seguidores</span>
              {prov.city && <span className="inline-flex items-center gap-1 whitespace-nowrap"><MapPin className="h-4 w-4" /> {prov.city}</span>}
              {/* adiantamento padrão dele (Fixly 14, pág. 7: "não está
                  aparecendo quando coloco nas configurações do profiler") */}
              {(prov.advance_pct ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap"><Wallet className="h-4 w-4" /> {prov.advance_pct}% adiantado</span>
              )}
            </div>
          </div>

          {/* Todos os serviços que ele presta */}
          {allCats.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-4">
              {allCats.map((c) => (
                <span key={c.slug} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-canvas rounded-full px-3 py-1.5">
                  <CategoryIcon slug={c.slug} className="h-3.5 w-3.5 shrink-0" /> {c.name}
                </span>
              ))}
            </div>
          )}
          {prov.specialties && (
            <p className="text-xs text-gray-light mt-2">Também faz: {prov.specialties}</p>
          )}

          {prov.bio && <p className="text-sm text-gray mt-4 leading-relaxed">{prov.bio}</p>}

          {empresa?.handle && (
            <Link
              href={`/e/${empresa.handle}`}
              className="mt-4 flex items-center gap-3 rounded-xl border border-black/10 px-4 py-3 hover:bg-black/[0.02] transition"
            >
              <Building2 className="h-5 w-5 text-ink shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-gray-light">Empresa</span>
                <span className="block text-sm font-semibold text-ink truncate">{empresa.company_name}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-gray-light shrink-0" />
            </Link>
          )}

          {elite ? (
            // Fixly 16, item 1: o texto solto dentro do flex virava 3 colunas
            // (cada nó de texto é um item). Agora é ícone + um bloco só.
            <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-success/5 text-success px-4 py-3">
              <ShieldCheck className="h-5 w-5 shrink-0 mt-px" />
              <div className="min-w-0">
                <p className="text-sm leading-snug">Serviços com <b>garantia Fixly</b></p>
                <p className="text-xs leading-snug text-success/80 mt-0.5">
                  10+ serviços concluídos e avaliação acima de 4,5 estrelas ·{" "}
                  <Link href="/legal/selo" className="underline underline-offset-2">regulamento</Link>
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-xl bg-black/[0.03] text-gray-light px-4 py-2.5 text-xs">
              Profissional disponível, mas ainda sem o Selo Fixly — sem garantia da plataforma.
            </div>
          )}

          {/* Fixly 16, item 2: entre o aviso do Selo e os botões */}
          {prov.handle && <CardPremiacoes handle={prov.handle} ganhos={trofeus} />}

          <div className="flex flex-wrap gap-2 mt-5">
            <Link
              href={`/app/contratante/solicitar?modo=orcamento&prestador=${prov.id}${category?.slug ? `&cat=${category.slug}` : ""}`}
              className="inline-flex items-center justify-center rounded-xl bg-primary text-ink px-5 h-11 font-semibold hover:bg-primary-dark transition"
            >
              Solicitar serviço
            </Link>
            <FollowButton providerId={prov.id} currentUserId={user?.id ?? null} initialFollowing={following} />
            <QrCard
              url={pageUrl}
              name={prov.full_name}
              handle={prov.handle}
              category={cardCat?.name ?? category?.name}
              headline={prov.card_headline || prov.headline}
              avatarUrl={avatarUrl}
              elite={elite}
              ratingLabel={rep.label}
              jobsDone={prov.jobs_done ?? 0}
              wallet={walletDisponivel()}
              autonomo
            />
            {avatarUrl && (
              // pré-carrega o avatar para o canvas do cartão poder desenhá-lo (mesmo host, CORS ok)
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="hidden" crossOrigin="anonymous" aria-hidden />
            )}
          </div>
        </div>

        {/* Portfólio */}
        <div>
          <h2 className="font-semibold text-ink mb-3">Portfólio</h2>
          {todosItens.length === 0 ? (
            <div className="bg-white rounded-2xl border border-black/5 p-10 text-center text-gray-light">
              Este profissional ainda não publicou fotos.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {grade.map((it: any) => (
                <Link
                  key={it.id}
                  href={`/p/${prov.handle}/fotos#f-${it.id}`}
                  className="relative aspect-square rounded-xl overflow-hidden bg-white block"
                >
                  {it.media_type === "video" ? (
                    <>
                      <video src={`${publicUrlBase + it.image_path}#t=0.1`} poster={it.poster_path ? publicUrlBase + it.poster_path : undefined} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                        <Play className="h-7 w-7 fill-white text-white" />
                      </span>
                    </>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={publicUrlBase + it.image_path} alt={it.caption ?? ""} loading="lazy" className="h-full w-full object-cover hover:scale-105 transition" />
                  )}
                </Link>
              ))}
              {restantes > 0 && (
                <Link
                  href={`/p/${prov.handle}/fotos`}
                  className="aspect-square rounded-xl bg-ink text-white flex flex-col items-center justify-center gap-1 hover:bg-ink-soft transition"
                  aria-label={`Ver todas as ${todosItens.length} publicações`}
                >
                  <Plus className="h-7 w-7" />
                  <span className="text-sm font-semibold">+{restantes}</span>
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Avaliações */}
        {(reviews ?? []).length > 0 && (
          <div>
            <h2 className="font-semibold text-ink mb-3">Avaliações de clientes</h2>
            <div className="space-y-2">
              {(reviews ?? []).map((rv: any, i: number) => (
                <div key={i} className="bg-white rounded-2xl border border-black/5 p-4">
                  <div className="flex items-center gap-2">
                    <div className="flex">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} className={`h-4 w-4 ${n <= rv.rating ? "fill-primary text-primary" : "text-black/15"}`} />
                      ))}
                    </div>
                    {rv.category && <span className="text-xs text-gray-light">· {rv.category}</span>}
                  </div>
                  <p className="text-sm text-gray mt-1.5">“{rv.review}”</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-center text-xs text-gray-light py-4">
          Perfil no <Link href="/" className="font-semibold text-ink">Fixly</Link> — serviços com pagamento protegido.
        </p>
      </main>
    </div>
  );
}
