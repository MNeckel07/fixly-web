import { requireRole } from "@/lib/auth";
import { LEGAL_PRONTO, LEGAL_VERSION } from "@/lib/legal";
import { AtualizacaoTermos } from "@/components/legal/AtualizacaoTermos";
import { UserNav, type NavItem } from "@/components/shell/UserNav";
import { emModoApp } from "@/lib/modoAppServidor";
import { createClient } from "@/lib/supabase/server";
import { trofeusNaoVistos } from "@/lib/trofeusServidor";
import { ComemoracaoTrofeus } from "@/components/trofeus/ComemoracaoTrofeus";

const ITEMS: NavItem[] = [
  { href: "/app/prestador", label: "Pedidos", icon: "inbox" },
  { href: "/app/prestador/trabalho", label: "Trabalho", icon: "wrench", badge: "servico", also: ["/app/prestador/calendario"] },
  { href: "/app/prestador/ganhos", label: "Ganhos", icon: "wallet" },
  { href: "/app/prestador/profiler", label: "Profiler", icon: "profiler", also: ["/app/prestador/conquistas"] },
  { href: "/app/prestador/suporte", label: "Suporte", icon: "support", badge: "ticket" },
  { href: "/app/prestador/perfil", label: "Perfil", icon: "user" },
];

export default async function PrestadorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireRole("prestador");
  // Fixly 16: quem aceitou uma versão anterior dos termos aceita a atual antes
  // de seguir. Só liga com os documentos completos (LEGAL_PRONTO).
  if (LEGAL_PRONTO && profile.terms_version !== LEGAL_VERSION) {
    return <AtualizacaoTermos versaoAnterior={profile.terms_version ?? null} />;
  }
  const app = await emModoApp();
  const novosTrofeus = await trofeusNaoVistos(await createClient());
  return (
    <div className="flex flex-col min-h-screen flex-1 bg-canvas">
      <UserNav items={ITEMS} name={profile.full_name} currentUserId={profile.id} modoApp={app} />
      <main className={`flex-1 max-w-5xl w-full mx-auto px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] ${app ? "" : "md:pb-6"}`}>
        {children}
      </main>
      {novosTrofeus.length > 0 && <ComemoracaoTrofeus ids={novosTrofeus.map((t) => t.trofeu_id)} />}
    </div>
  );
}
