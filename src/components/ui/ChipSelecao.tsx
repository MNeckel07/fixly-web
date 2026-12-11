import { Check } from "lucide-react";
import { CategoryIcon } from "@/components/ui/icons";

/**
 * Chip de seleção de categoria (Fixly 16, itens 3b e 10).
 *
 * Antes cada tela tinha uma GRADE de 2 colunas com caixas de largura fixa: a
 * 390 px sobravam ~120 px para o nome, e "Impermeabilização" saía da caixa,
 * "Ar-condicionado" e "Instalações a gás" quebravam em duas linhas centradas.
 * Agora o chip tem o tamanho do próprio texto e os chips se acomodam em linhas
 * (`ChipsLinha`): nenhum nome de categoria quebra nem vaza, em largura nenhuma.
 */
export function ChipSelecao({
  slug,
  nome,
  ativo,
  onClick,
  marcador = "check",
}: {
  slug?: string | null;
  nome: string;
  ativo: boolean;
  onClick: () => void;
  /** "check" = escolha múltipla; "radio" = escolha única (sem o ✓) */
  marcador?: "check" | "radio";
}) {
  return (
    <button
      type="button"
      role={marcador === "radio" ? "radio" : "checkbox"}
      aria-checked={ativo}
      onClick={onClick}
      className={`inline-flex h-10 max-w-full items-center gap-1.5 rounded-full border pl-3 pr-3.5 text-[13px] whitespace-nowrap transition active:scale-[0.97] ${
        ativo
          ? "border-primary bg-primary/15 text-ink font-semibold"
          : "border-black/10 bg-white text-gray hover:border-black/20"
      }`}
    >
      {ativo && marcador === "check" ? (
        <Check className="h-4 w-4 shrink-0 text-primary-dark" strokeWidth={2.5} />
      ) : (
        <CategoryIcon slug={slug ?? undefined} className="h-4 w-4 shrink-0" />
      )}
      <span className="truncate">{nome}</span>
    </button>
  );
}

export function ChipsLinha({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}
