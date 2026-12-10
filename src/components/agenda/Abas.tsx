import Link from "next/link";

/**
 * Abas de "Trabalhos" (Fixly Calendar, pág. 2: "[ Ganhos ] [ Calendário ]
 * [ Histórico ]") e de "Meus Serviços" do cliente. Links simples — cada aba é
 * uma página, e o menu principal não ganha um 7º item no celular.
 */
export function Abas({ itens, ativa }: { itens: { href: string; rotulo: string }[]; ativa: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto no-scrollbar border-b border-black/5 mb-5 -mx-1 px-1" aria-label="Seções">
      {itens.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.href === ativa ? "page" : undefined}
          className={`shrink-0 px-3.5 py-2.5 text-sm font-semibold border-b-2 -mb-px transition ${
            i.href === ativa ? "border-primary text-ink" : "border-transparent text-gray hover:text-ink"
          }`}
        >
          {i.rotulo}
        </Link>
      ))}
    </nav>
  );
}

export const ABAS_PRESTADOR = [
  { href: "/app/prestador/trabalho", rotulo: "Trabalhos atuais" },
  { href: "/app/prestador/trabalho/propostas", rotulo: "Propostas enviadas" },
  { href: "/app/prestador/calendario", rotulo: "Calendário" },
];

export const ABAS_CONTRATANTE = [
  { href: "/app/contratante/historico", rotulo: "Meus serviços" },
  { href: "/app/contratante/calendario", rotulo: "Calendário" },
];

/** Fixly 15, pág. 3: a comunidade sai de dentro do editor ("como se fosse um instagram"). */
export const ABAS_PROFILER = [
  { href: "/app/prestador/profiler", rotulo: "Meu Profiler" },
  { href: "/app/prestador/profiler/comunidade", rotulo: "Comunidade" },
];
