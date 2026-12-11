import Link from "next/link";
import { notFound } from "next/navigation";
import { DOCUMENTOS, docPorSlug, linhaVersao, type SlugLegal } from "@/lib/legal";
import { DOCS_V2 } from "@/content/legal/v2";
import { DocumentoLegal, sumario } from "@/components/legal/DocumentoLegal";
import { Imprimir } from "@/components/legal/Imprimir";

export function generateStaticParams() {
  return DOCUMENTOS.map((d) => ({ doc: d.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }) {
  const d = docPorSlug((await params).doc);
  return { title: d ? `${d.titulo} — Fixly` : "Fixly" };
}

export default async function DocumentoPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const d = docPorSlug(doc);
  if (!d) notFound();
  const md = DOCS_V2[d.slug as SlugLegal];
  const itens = sumario(md);
  const { versao, vigencia } = linhaVersao();

  return (
    <article>
      <Link href="/legal" className="text-sm text-gray hover:text-ink">
        Termos e políticas
      </Link>
      <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">{d.titulo}</h1>
      <p className="mt-1 text-sm text-gray">
        Versão {versao}
        {vigencia ? ` · vigente a partir de ${vigencia}` : ""}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
        <details className="group w-full rounded-xl border border-black/10 bg-white">
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-ink">
            Índice <span className="font-normal text-gray-light">· {itens.length} itens</span>
          </summary>
          <ol className="space-y-1 border-t border-black/5 px-4 py-3 text-sm">
            {itens.map((it) => (
              <li key={it.id}>
                <a href={`#${it.id}`} className="block py-1 text-gray hover:text-ink">
                  {it.titulo}
                </a>
              </li>
            ))}
          </ol>
        </details>
        <Imprimir />
      </div>

      <div className="mt-6 rounded-2xl border border-black/5 bg-white p-5 sm:p-8">
        <DocumentoLegal md={md} />
      </div>
    </article>
  );
}
