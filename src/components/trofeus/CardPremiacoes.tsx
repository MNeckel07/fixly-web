import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { destaquesDoPerfil, icone, trofeuPorId } from "@/lib/trofeus";

/**
 * Card "Ver premiações do perfil" (Fixly 16, item 2) — mesmo desenho do card
 * da Empresa logo acima: ícone, título e seta. Mostra os 2 troféus em
 * destaque e leva à página com todos. Sem troféu nenhum, não aparece.
 */
export function CardPremiacoes({
  handle,
  ganhos,
}: {
  handle: string;
  ganhos: { trofeu_id: string; destaque?: boolean | null }[];
}) {
  const validos = ganhos.filter((g) => trofeuPorId(g.trofeu_id));
  if (validos.length === 0) return null;
  const dois = destaquesDoPerfil(validos);
  const nomes = dois.map((g) => trofeuPorId(g.trofeu_id)!.nome).join(" · ");

  return (
    <Link
      href={`/p/${handle}/trofeus`}
      className="mt-3 flex items-center gap-2.5 rounded-xl border border-black/10 px-3 py-3 sm:gap-3 sm:px-4 hover:bg-black/[0.02] transition"
    >
      <span className="flex shrink-0 items-center -space-x-2" aria-hidden>
        {dois.length === 0 ? (
          <Trophy className="h-5 w-5 text-ink" />
        ) : (
          dois.map((g) => (
            <span key={g.trofeu_id} className="flex h-9 w-9 items-end justify-center rounded-full bg-ink ring-2 ring-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={icone(g.trofeu_id)} alt="" className="h-8 w-auto object-contain" />
            </span>
          ))
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">Ver premiações do perfil</span>
        <span className="block truncate text-xs text-gray-light">{nomes}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-gray-light" />
    </Link>
  );
}
