"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, Star, BadgeCheck, ShieldCheck, MapPin, LocateFixed, Play } from "lucide-react";
import { CategoryIcon } from "@/components/ui/icons";
import { FollowButton } from "@/components/profiler/FollowButton";
import { providerReputation } from "@/lib/reputation";

type Provider = {
  id: string;
  full_name: string;
  handle: string | null;
  rating: number | null;
  jobs_done: number | null;
  bio: string | null;
  city: string | null;
  avatar_path: string | null;
  seal_active?: boolean | null;
  category: { name: string; slug: string } | null;
  distanciaKm?: number | null;
};

export type Miniatura = { path: string; video: boolean; poster?: string | null };
export type FiltroAtual = { tipo: "todos" } | { tipo: "cidade"; cidade: string } | { tipo: "perto" };

const avatarBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/`;

export function ProfilerDirectory({
  providers,
  currentUserId = null,
  followingIds = [],
  showRequestButton = true,
  miniaturas = {},
  portfolioBase = "",
  cidades = [],
  filtro = { tipo: "todos" },
  localCadastro = null,
}: {
  providers: Provider[];
  currentUserId?: string | null;
  followingIds?: string[];
  showRequestButton?: boolean;
  /** id do profissional -> até 4 itens do portfólio (destaques primeiro). */
  miniaturas?: Record<string, Miniatura[]>;
  portfolioBase?: string;
  /** cidades com profissional, para o filtro (Fixly 14, pág. 4) */
  cidades?: string[];
  filtro?: FiltroAtual;
  /** ponto do cadastro de quem está logado — "perto de mim" sem pedir GPS */
  localCadastro?: { lat: number; lng: number } | null;
}) {
  const followingSet = new Set(followingIds);
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const list = query
    ? providers.filter(
        (p) =>
          p.full_name.toLowerCase().includes(query) ||
          p.category?.name.toLowerCase().includes(query) ||
          p.bio?.toLowerCase().includes(query),
      )
    : providers;

  return (
    <div>
      <FiltroRegiao cidades={cidades} filtro={filtro} localCadastro={localCadastro} />

      <div className="relative mb-5">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-light" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nome, categoria ou especialidade..."
          className="w-full h-11 pl-9 pr-3 rounded-xl border border-black/10 outline-none focus:border-primary text-[15px]"
        />
      </div>

      {list.length === 0 ? (
        <p className="text-center text-gray py-10">
          {filtro.tipo === "perto"
            ? "Nenhum profissional atende essa região ainda. Veja todos ou busque outra cidade."
            : "Nenhum profissional encontrado."}
        </p>
      ) : (
        <div className="space-y-3">
          {list.map((p) => {
            // `seal_active` MANDA quando vem do banco: é ele que carrega a
            // revogação feita pela equipe.
            const rep = providerReputation(p.rating, p.jobs_done, p.seal_active);
            const elite = rep.elite;
            const fotos = (miniaturas[p.id] ?? []).slice(0, 4);
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-black/5 p-5">
                <div className="flex items-start gap-3">
                  {p.avatar_path ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarBase + p.avatar_path} alt={p.full_name} className="h-12 w-12 rounded-xl object-cover shrink-0" />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-canvas text-ink shrink-0">
                      <CategoryIcon slug={p.category?.slug} className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-semibold text-ink">{p.full_name}</p>
                      {elite && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-success bg-success/10 px-2 py-0.5 rounded-full">
                          <ShieldCheck className="h-3 w-3" /> Selo Fixly
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-light">
                      {p.category?.name ?? "Profissional"}
                      {p.city ? ` · ${p.city}` : ""}
                      {p.distanciaKm != null ? ` · a ${p.distanciaKm} km` : ""}
                    </p>
                    {p.bio && <p className="text-sm text-gray mt-1 line-clamp-2">{p.bio}</p>}
                    <div className="flex items-center gap-3 mt-2 text-xs text-gray">
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3.5 w-3.5 fill-primary text-primary" /> {rep.label}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <BadgeCheck className="h-3.5 w-3.5" /> {p.jobs_done ?? 0} serviços
                      </span>
                    </div>
                  </div>
                </div>
                {/* Miniaturas são LINKS para o perfil, não para o arquivo (Fixly 13.2) */}
                {fotos.length > 0 && p.handle && (
                  <Link href={`/p/${p.handle}`} className="mt-3 grid grid-cols-4 gap-1.5 group">
                    {fotos.map((f) => (
                      <span key={f.path} className="relative aspect-square overflow-hidden rounded-lg bg-canvas border border-black/5">
                        {f.video ? (
                          <>
                            <video src={`${portfolioBase + f.path}#t=0.1`} poster={f.poster ? portfolioBase + f.poster : undefined} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                              <Play className="h-5 w-5 fill-white text-white" />
                            </span>
                          </>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={portfolioBase + f.path}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover transition group-hover:brightness-95"
                          />
                        )}
                      </span>
                    ))}
                  </Link>
                )}

                {/*
                  BOTÕES NO CELULAR (Fixly 14.3, item 3): "quando seguimos a
                  pessoa, o Ver portfólio fica errado". Eram três botões numa
                  linha só; "Seguindo" é mais largo que "Seguir" e, a 390 px,
                  esmagava o "Ver portfólio" em duas linhas. No celular o
                  seguir fica só com o ícone (o texto volta a partir do `sm`).
                */}
                <div className="mt-3 flex gap-2 items-stretch">
                  {p.handle && (
                    <Link
                      href={`/p/${p.handle}`}
                      className="flex-1 min-w-0 inline-flex items-center justify-center h-10 px-2 rounded-xl border border-black/10 text-ink font-semibold text-sm whitespace-nowrap hover:bg-black/[0.03] transition"
                    >
                      Ver portfólio
                    </Link>
                  )}
                  {showRequestButton && (
                    // `prestador=` direciona o pedido a ELE (combina a visita no chat)
                    <Link
                      href={`/app/contratante/solicitar?modo=orcamento&prestador=${p.id}${p.category?.slug ? `&cat=${p.category.slug}` : ""}`}
                      className="flex-1 min-w-0 inline-flex items-center justify-center h-10 px-2 rounded-xl bg-primary text-ink font-semibold text-sm whitespace-nowrap hover:bg-primary-dark transition"
                    >
                      Solicitar
                    </Link>
                  )}
                  <span className="shrink-0 [&>*]:!h-10">
                    <FollowButton providerId={p.id} currentUserId={currentUserId} initialFollowing={followingSet.has(p.id)} compact />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * "Todos · Perto de mim · [cidade]" — o filtro vive na URL (`?perto=` /
 * `?cidade=`), para a página poder ser compartilhada já filtrada e para a
 * conta de distância acontecer no servidor.
 */
function FiltroRegiao({
  cidades,
  filtro,
  localCadastro,
}: {
  cidades: string[];
  filtro: FiltroAtual;
  localCadastro: { lat: number; lng: number } | null;
}) {
  const router = useRouter();
  const path = usePathname();
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState("");
  const regiaoDaUrl = useSearchParams().get("regiao");
  const [regiao, setRegiao] = useState(filtro.tipo === "cidade" ? filtro.cidade : (regiaoDaUrl ?? ""));

  async function buscarRegiao() {
    const texto = regiao.trim();
    if (!texto) return ir("");
    const sa = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const cidade = cidades.find((c) => sa(c) === sa(texto));
    if (cidade) return ir(`cidade=${encodeURIComponent(cidade)}`);
    setBuscando(true);
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(texto)}`,
        { headers: { "Accept-Language": "pt-BR" } },
      );
      const [lugar] = (await r.json()) as { lat: string; lon: string }[];
      if (!lugar) {
        setAviso(`Não encontramos "${texto}". Tente o nome da cidade ou do bairro.`);
        return;
      }
      ir(`perto=${Number(lugar.lat).toFixed(3)},${Number(lugar.lon).toFixed(3)}&regiao=${encodeURIComponent(texto)}`);
    } catch {
      setAviso("Não foi possível buscar agora. Tente de novo.");
    } finally {
      setBuscando(false);
    }
  }

  function ir(qs: string) {
    setAviso("");
    router.push(qs ? `${path}?${qs}` : path);
  }

  function pertoDeMim() {
    const usarCadastro = () => {
      if (localCadastro) {
        ir(`perto=${localCadastro.lat.toFixed(3)},${localCadastro.lng.toFixed(3)}`);
      } else {
        setAviso("Não conseguimos sua localização. Escolha a cidade.");
      }
    };
    if (!("geolocation" in navigator)) return usarCadastro();
    setBuscando(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBuscando(false);
        // 3 casas ≈ 100 m: basta para a conta e não grava o ponto exato na URL
        ir(`perto=${pos.coords.latitude.toFixed(3)},${pos.coords.longitude.toFixed(3)}`);
      },
      () => {
        setBuscando(false);
        usarCadastro();
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }

  const chip = (ativo: boolean) =>
    `inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-sm font-medium border transition whitespace-nowrap ${
      ativo ? "border-ink bg-ink text-white" : "border-black/10 bg-white text-ink hover:bg-black/[0.03]"
    }`;

  return (
    <div className="mb-4">
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button type="button" onClick={() => ir("")} className={chip(filtro.tipo === "todos")}>
          Todos
        </button>
        <button type="button" onClick={pertoDeMim} className={chip(filtro.tipo === "perto" && !regiaoDaUrl)} disabled={buscando}>
          <LocateFixed className="h-4 w-4" /> {buscando ? "Localizando..." : "Perto de mim"}
        </button>
      </div>
      {/* Fixly 15, pág. 3: "uma barra de pesquisa pra gente conseguir pesquisar
          as regiões". Cidade com profissional cadastrado filtra pela cidade;
          qualquer outro lugar (bairro, cidade vizinha) é localizado no mapa e
          vira "quem atende ali" — o mesmo filtro do "Perto de mim". */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          buscarRegiao();
        }}
        className="mt-2 flex gap-2"
        role="search"
      >
        <div className="relative flex-1">
          <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-light" />
          <input
            value={regiao}
            onChange={(e) => setRegiao(e.target.value)}
            list="fixly-cidades"
            placeholder="Buscar cidade ou bairro"
            aria-label="Buscar região"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-black/10 bg-white text-sm outline-none focus:border-primary"
          />
          <datalist id="fixly-cidades">
            {cidades.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <button
          type="submit"
          disabled={buscando || !regiao.trim()}
          className="h-10 px-4 rounded-xl bg-primary text-ink text-sm font-semibold disabled:opacity-50"
        >
          {buscando ? "Buscando..." : "Buscar"}
        </button>
      </form>
      {aviso && <p className="text-xs text-danger mt-1.5">{aviso}</p>}
    </div>
  );
}
