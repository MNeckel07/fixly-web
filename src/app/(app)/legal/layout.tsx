import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { Voltar } from "@/components/legal/Voltar";
import { EMPRESA } from "@/lib/legal";

/** Casca das páginas jurídicas: públicas, sem login, iguais no site e no app. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  const id = [EMPRESA["RAZÃO SOCIAL"], EMPRESA.CNPJ ? `CNPJ ${EMPRESA.CNPJ}` : null, EMPRESA["ENDEREÇO"]].filter(Boolean);
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-20 bg-ink pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Voltar />
          <Link href="/" aria-label="Fixly">
            <Logo size={20} />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 pb-[calc(3rem+env(safe-area-inset-bottom))]">{children}</main>
      <footer className="mx-auto max-w-3xl px-4 pb-10 text-xs leading-5 text-gray-light">
        {id.length > 0 && <p>{id.join(" · ")}</p>}
        {EMPRESA["E-MAIL"] && <p>Atendimento: {EMPRESA["E-MAIL"]}</p>}
      </footer>
    </div>
  );
}
