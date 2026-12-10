import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { TROFEUS, icone, iconeBloqueado } from "@/lib/trofeus";

/** Faixa no Profiler que leva para "Conquistas", com os troféus em miniatura. */
export function AtalhoConquistas({ ganhos }: { ganhos: string[] }) {
  const tem = new Set(ganhos);
  const quantos = TROFEUS.filter((t) => tem.has(t.id)).length;
  // os ganhos primeiro; completa com os próximos em cinza até 4 miniaturas
  const vitrine = [...TROFEUS.filter((t) => tem.has(t.id)), ...TROFEUS.filter((t) => !tem.has(t.id))].slice(0, 4);

  return (
    <Link
      href="/app/prestador/conquistas"
      className="trofeu-vitrine flex items-center gap-4 rounded-2xl bg-ink px-4 py-3 text-white transition hover:bg-ink-soft"
    >
      <span className="flex -space-x-2">
        {vitrine.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={t.id}
            src={tem.has(t.id) ? icone(t.id) : iconeBloqueado(t.id)}
            alt=""
            className={`h-11 w-11 object-contain ${tem.has(t.id) ? "" : "opacity-60"}`}
          />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Conquistas</span>
        <span className="block text-sm text-white/60 tabular-nums">{quantos} de {TROFEUS.length} troféus</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-white/50" />
    </Link>
  );
}
