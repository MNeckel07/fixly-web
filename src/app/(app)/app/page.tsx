import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";
import { ROLE_HOME } from "@/lib/brand";
import { emModoApp } from "@/lib/modoAppServidor";
import type { CSSProperties } from "react";
import { BroomSparkles, Droplets, Hammer, PaintRoller, Wrench, Zap } from "lucide-react";
import { Logo } from "@/components/ui/Logo";

/** Os serviços da casa em volta do Fixly — a órbita da tela de entrada. */
const SERVICOS = [Wrench, PaintRoller, Zap, Droplets, Hammer, BroomSparkles];

export const dynamic = "force-dynamic";
export const metadata = { title: "Fixly" };

/**
 * ENTRADA DO APP — é aqui que o ícone da tela de início abre (`/app?origem=app`).
 *
 * Antes não existia página em `/app`: quem já estava logado e tocava no ícone
 * caía num "não encontrado". Agora:
 *   - logado → direto para a home do papel (como um app que lembra de você);
 *   - sem login, no app → boas-vindas de app (não a vitrine do site);
 *   - sem login, no navegador → o login de sempre.
 */
export default async function EntradaDoApp({ searchParams }: { searchParams: Promise<{ origem?: string }> }) {
  const { profile } = await getProfile();
  if (profile && profile.role !== "admin") redirect(ROLE_HOME[profile.role]);

  const { origem } = await searchParams;
  if (origem !== "app" && !(await emModoApp())) redirect("/login");

  return (
    <div className="app-boas-vindas relative flex min-h-dvh flex-1 flex-col overflow-hidden bg-ink text-white">
      <div className="flex flex-1 flex-col items-center justify-center px-8 pt-[env(safe-area-inset-top)] text-center">
        <div className="app-palco">
          <div className="app-orbita" aria-hidden>
            {SERVICOS.map((Icone, i) => (
              <span key={i} className="app-orbita-lugar" style={{ "--i": i, "--n": SERVICOS.length } as CSSProperties}>
                <span className="app-orbita-em-pe">
                  <span className="app-orbita-chip">
                    <Icone className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                </span>
              </span>
            ))}
          </div>
          <div className="app-boas-vindas-marca">
            <Logo size={44} />
          </div>
        </div>
        <p className="app-entra app-entra-2 mt-6 max-w-[17rem] text-lg leading-snug text-white/70">
          Serviços para a sua casa, com preço na hora.
        </p>
      </div>

      <div className="app-entra app-entra-3 mx-auto flex w-full max-w-sm flex-col gap-3 px-6 pb-[calc(1.75rem+env(safe-area-inset-bottom))]">
        <Link
          href="/login"
          className="flex h-[52px] items-center justify-center rounded-2xl bg-primary text-[17px] font-semibold text-ink transition-transform active:scale-[0.97]"
        >
          Entrar
        </Link>
        <Link
          href="/cadastro"
          className="flex h-[52px] items-center justify-center rounded-2xl bg-white/10 text-[17px] font-semibold text-white transition-transform active:scale-[0.97]"
        >
          Criar conta
        </Link>
      </div>
    </div>
  );
}
