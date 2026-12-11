import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { LEGAL_VERSION } from "@/lib/legal";

/**
 * "Termos e políticas" no Perfil (Fixly 16): onde o usuário consulta, a
 * qualquer momento, o que aceitou e quando — e chega aos quatro documentos.
 */
export function CardTermos({ versao, aceitoEm }: { versao: string | null; aceitoEm: string | null }) {
  const quando = aceitoEm
    ? new Date(aceitoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" })
    : null;
  return (
    <div className="max-w-lg mx-auto mt-4">
      <Link
        href="/legal"
        className="flex items-center gap-3 rounded-2xl border border-black/5 bg-white p-5 transition hover:border-primary/40"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-canvas text-ink">
          <FileText className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">Termos e políticas</span>
          <span className="block text-sm text-gray">
            {versao ? `Você aceitou a versão ${versao}${quando ? ` em ${quando}` : ""}` : `Versão vigente ${LEGAL_VERSION}`}
          </span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-gray-light" />
      </Link>
    </div>
  );
}
