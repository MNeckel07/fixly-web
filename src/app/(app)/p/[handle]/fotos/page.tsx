import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/ui/Logo";

export const dynamic = "force-dynamic";

/**
 * Todas as publicações do profissional (o "+" da 9ª casa do perfil — Fixly
 * 14, pág. 4). Uma coluna, como um feed: foto inteira, vídeo tocável e a
 * legenda embaixo. Pública, como o perfil.
 */
export default async function FotosDoProfissional({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const supabase = await createClient();

  const { data: prov } = await supabase
    .from("profiles")
    .select("id, full_name, handle")
    .ilike("handle", handle)
    .eq("role", "prestador")
    .eq("status", "aprovado")
    .maybeSingle();
  if (!prov) notFound();

  const { data: items } = await supabase
    .from("portfolio_items")
    .select("id, image_path, poster_path, caption, media_type, created_at")
    .eq("provider_id", prov.id)
    .order("created_at", { ascending: false });

  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/`;

  return (
    <div className="min-h-screen bg-canvas overflow-x-hidden">
      <header className="bg-ink text-white">
        <div className="max-w-xl mx-auto flex items-center justify-between px-4 py-3">
          <Link href="/" aria-label="Fixly">
            <Logo size={22} />
          </Link>
          <Link href={`/p/${prov.handle}`} className="text-sm text-white/80 hover:text-white">
            Ver perfil
          </Link>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-6 space-y-4">
        <Link href={`/p/${prov.handle}`} className="inline-flex items-center gap-1 text-sm text-gray hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> {prov.full_name}
        </Link>
        <h1 className="text-xl font-bold text-ink">Trabalhos publicados</h1>

        {(items ?? []).length === 0 ? (
          <p className="text-gray-light">Nenhuma publicação ainda.</p>
        ) : (
          (items ?? []).map((it: any) => (
            <article key={it.id} id={`f-${it.id}`} className="scroll-mt-4 bg-white rounded-2xl border border-black/5 overflow-hidden">
              {it.media_type === "video" ? (
                <video src={base + it.image_path} poster={it.poster_path ? base + it.poster_path : undefined} controls playsInline preload="metadata" className="w-full max-h-[640px] bg-black" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={base + it.image_path} alt={it.caption ?? ""} loading="lazy" className="w-full max-h-[640px] object-contain bg-black/[0.03]" />
              )}
              {(it.caption || it.created_at) && (
                <div className="px-4 py-3">
                  {it.caption && <p className="text-sm text-ink">{it.caption}</p>}
                  <p className="text-xs text-gray-light mt-0.5">
                    {new Date(it.created_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
              )}
            </article>
          ))
        )}
      </main>
    </div>
  );
}
