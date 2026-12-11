import Link from "next/link";
import { notFound } from "next/navigation";
import { TERMS, TERMS_VERSION } from "@/lib/terms";

export const metadata = { title: "Versões anteriores — Fixly" };

/**
 * Histórico (Termos item 1). A 1.3 é o texto que o app mostrava no cadastro
 * até a rodada Fixly 16 — quem se cadastrou antes aceitou ESTE texto, e é ele
 * que `profiles.terms_version = '1.x'` aponta.
 */
export default async function VersaoAnterior({ params }: { params: Promise<{ versao: string }> }) {
  const { versao } = await params;
  if (versao !== TERMS_VERSION) notFound();
  return (
    <article className="space-y-6">
      <div>
        <Link href="/legal" className="text-sm text-gray hover:text-ink">
          Termos e políticas
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-ink">Versão {versao} (anterior)</h1>
        <p className="mt-1 text-sm text-gray">Texto exibido no cadastro até dezembro de 2026. Substituído pela versão 2.0.</p>
      </div>
      {(["contratante", "prestador"] as const).map((r) => (
        <section key={r} className="rounded-2xl border border-black/5 bg-white p-5 sm:p-8">
          <h2 className="mb-4 text-lg font-bold text-ink">{TERMS[r].title}</h2>
          <div className="space-y-4 text-base leading-7">
            {TERMS[r].sections.map((s) => (
              <div key={s.h}>
                <h3 className="font-semibold text-ink">{s.h}</h3>
                <p className="mt-1 text-ink/90">{s.p}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}
