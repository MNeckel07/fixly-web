import "server-only";

import { haversineKm } from "@/lib/pricing";

/**
 * Diretório do Profiler — o MESMO carregamento para a página aberta
 * (`/profissionais`, sem login) e para a logada (`/app/contratante/profiler`).
 *
 * FILTRO POR REGIÃO (Fixly 14, pág. 4): *"colocar para filtrar por região,
 * apenas perto de mim, ou Curitiba"*.
 *
 * ⚠️ A distância é calculada AQUI, no servidor, e só o número arredondado vai
 * para a tela. A coordenada do profissional é a base de atendimento dele; ela
 * não precisa nem deve viajar para o navegador de quem está só olhando.
 *
 * "Perto de mim" = profissionais cujo RAIO DE ATENDIMENTO alcança o ponto de
 * quem procura — é a mesma régua que decide se o pedido chega a ele. Mostrar
 * alguém a 8 km que só atende 5 km seria mostrar quem não vai atender.
 */

export type FiltroRegiao =
  | { tipo: "todos" }
  | { tipo: "cidade"; cidade: string }
  | { tipo: "perto"; lat: number; lng: number };

export interface ProfissionalDaLista {
  id: string;
  full_name: string;
  handle: string | null;
  rating: number | null;
  jobs_done: number | null;
  bio: string | null;
  city: string | null;
  avatar_path: string | null;
  seal_active: boolean | null;
  advance_pct: number | null;
  category: { name: string; slug: string } | null;
  distanciaKm: number | null;
}

export interface Miniatura {
  path: string;
  video: boolean;
  poster?: string | null;
}

/** Lê o filtro da URL: `?cidade=Curitiba` ou `?perto=-25.43,-49.27`. */
export function filtroDaUrl(sp: { cidade?: string; perto?: string }): FiltroRegiao {
  if (sp.perto) {
    const [la, ln] = sp.perto.split(",").map(Number);
    if (Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180) {
      return { tipo: "perto", lat: la, lng: ln };
    }
  }
  if (sp.cidade && sp.cidade.trim()) return { tipo: "cidade", cidade: sp.cidade.trim() };
  return { tipo: "todos" };
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export async function carregarDiretorio(
  supabase: any,
  filtro: FiltroRegiao,
): Promise<{ providers: ProfissionalDaLista[]; miniaturas: Record<string, Miniatura[]>; cidades: string[] }> {
  const { data } = await supabase
    .from("profiles")
    .select(
      "id, full_name, handle, rating, jobs_done, bio, city, avatar_path, seal_active, advance_pct, lat, lng, service_radius_km, category:service_categories!profiles_category_id_fkey(name, slug)",
    )
    .eq("role", "prestador")
    .eq("status", "aprovado")
    .order("rating", { ascending: false });

  const todos = (data ?? []) as any[];
  const cidades = [...new Set(todos.map((p) => (p.city ?? "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );

  let lista = todos.map((p) => {
    const distancia =
      filtro.tipo === "perto" && p.lat != null && p.lng != null
        ? haversineKm({ lat: filtro.lat, lng: filtro.lng }, { lat: p.lat, lng: p.lng })
        : null;
    return { p, distancia };
  });

  if (filtro.tipo === "cidade") {
    const alvo = semAcento(filtro.cidade);
    lista = lista.filter(({ p }) => semAcento(p.city ?? "") === alvo);
  } else if (filtro.tipo === "perto") {
    lista = lista
      .filter(({ p, distancia }) => distancia != null && distancia <= Number(p.service_radius_km ?? 10))
      .sort((a, b) => (a.distancia ?? 0) - (b.distancia ?? 0));
  }

  const providers: ProfissionalDaLista[] = lista.map(({ p, distancia }) => ({
    id: p.id,
    full_name: p.full_name,
    handle: p.handle,
    rating: p.rating,
    jobs_done: p.jobs_done,
    bio: p.bio,
    city: p.city,
    avatar_path: p.avatar_path,
    seal_active: p.seal_active,
    advance_pct: p.advance_pct,
    category: Array.isArray(p.category) ? p.category[0] : p.category,
    // arredondado: "a 3 km", nunca a coordenada
    distanciaKm: distancia == null ? null : Math.max(1, Math.round(distancia)),
  }));

  /**
   * Miniaturas: os DESTAQUES escolhidos pelo profissional vêm primeiro (0042);
   * sem destaque, as mais recentes. Uma consulta para a lista inteira.
   */
  const miniaturas: Record<string, Miniatura[]> = {};
  const ids = providers.map((p) => p.id);
  if (ids.length > 0) {
    const { data: fotos } = await supabase
      .from("portfolio_items")
      .select("provider_id, image_path, poster_path, media_type, featured, created_at")
      .in("provider_id", ids)
      .order("featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(600);
    for (const f of (fotos ?? []) as any[]) {
      const l = (miniaturas[f.provider_id] ??= []);
      if (l.length < 4) l.push({ path: f.image_path, video: f.media_type === "video", poster: f.poster_path ?? null });
    }
  }

  return { providers, miniaturas, cidades };
}
