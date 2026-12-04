import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/ui/Logo";
import { ProfilerDirectory } from "@/components/contratante/ProfilerDirectory";
import { carregarDiretorio, filtroDaUrl } from "@/lib/profilerDirectory";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profissionais — Fixly",
  description:
    "Veja o perfil, as fotos e as avaliações dos profissionais do Fixly antes de pedir o serviço.",
};

/**
 * PROFILERS SEM LOGIN (Fixly 14, pág. 1 e 4): *"seria legal se não
 * precisasse de login para ver os profilers, daí a pessoa aperta em ver
 * profiler e ela vai pra tipo um insta"*.
 *
 * Fora de `/app`, então o proxy não pede sessão (como `/p/<handle>`). Só
 * existe no SITE — `lib/appRole.ts` devolve 404 no painel. Lê apenas o que a
 * RLS já mostra a qualquer um (prestador aprovado; portfólio é vitrine).
 * Seguir e solicitar pedem login, como antes.
 */
export default async function ProfissionaisPage({
  searchParams,
}: {
  searchParams: Promise<{ cidade?: string; perto?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const filtro = filtroDaUrl(sp);
  const { providers, miniaturas, cidades } = await carregarDiretorio(supabase, filtro);

  let followingIds: string[] = [];
  if (user) {
    const { data: follows } = await supabase.from("follows").select("following_id").eq("follower_id", user.id);
    followingIds = (follows ?? []).map((f: any) => f.following_id);
  }

  const portfolioBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/`;

  return (
    <div className="min-h-screen bg-canvas overflow-x-hidden">
      <header className="bg-ink text-white">
        <div className="max-w-2xl mx-auto flex items-center justify-between px-4 py-3">
          <Link href="/" aria-label="Fixly">
            <Logo size={22} />
          </Link>
          <Link
            href={user ? "/login" : "/cadastro"}
            className="text-sm bg-primary text-ink font-semibold rounded-lg px-3 py-1.5"
          >
            {user ? "Abrir o Fixly" : "Criar conta grátis"}
          </Link>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6">
        <h1 className="text-2xl font-bold text-ink mb-1">Profissionais</h1>
        <p className="text-gray mb-5">
          Cada profissional tem um perfil com fotos do trabalho e as avaliações de quem já contratou.
        </p>
        <ProfilerDirectory
          providers={providers}
          currentUserId={user?.id ?? null}
          followingIds={followingIds}
          miniaturas={miniaturas}
          portfolioBase={portfolioBase}
          cidades={cidades}
          filtro={filtro.tipo === "perto" ? { tipo: "perto" } : filtro}
        />
        <p className="text-center text-xs text-gray-light py-6">
          No <Link href="/" className="font-semibold text-ink">Fixly</Link> o pagamento fica protegido até você aprovar o serviço.
        </p>
      </main>
    </div>
  );
}
