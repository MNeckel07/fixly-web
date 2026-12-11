import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/ui/Logo";
import { trofeusPublicos } from "@/lib/trofeusServidor";
import { EstantePublica } from "@/components/trofeus/EstantePublica";

export const dynamic = "force-dynamic";

/** Todos os troféus do profissional (Fixly 16, item 2: clicar no card leva aqui). */
export default async function TrofeusDoPerfil({ params }: { params: Promise<{ handle: string }> }) {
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
  const ganhos = await trofeusPublicos(supabase, prov.id);

  return (
    <div className="min-h-screen bg-canvas">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link href="/" aria-label="Fixly">
            <Logo size={22} />
          </Link>
          <Link href="/login" className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-ink">
            Abrir o Fixly
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <Link href={`/p/${prov.handle}`} className="inline-flex items-center gap-1.5 text-sm text-gray hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> {prov.full_name}
        </Link>
        <h1 className="text-2xl font-bold text-ink">Premiações</h1>
        {ganhos.length === 0 ? (
          <div className="rounded-2xl border border-black/5 bg-white p-10 text-center text-gray-light">
            Este profissional ainda não tem troféus.
          </div>
        ) : (
          <EstantePublica ganhos={ganhos} grade />
        )}
      </main>
    </div>
  );
}
