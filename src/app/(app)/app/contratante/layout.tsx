import { requireRole } from "@/lib/auth";
import { LEGAL_PRONTO, LEGAL_VERSION } from "@/lib/legal";
import { AtualizacaoTermos } from "@/components/legal/AtualizacaoTermos";
import { UserNav, type NavItem } from "@/components/shell/UserNav";
import { emModoApp } from "@/lib/modoAppServidor";

const ITEMS: NavItem[] = [
  { href: "/app/contratante", label: "Início", icon: "home" },
  { href: "/app/contratante/solicitar", label: "Solicitar", icon: "plus" },
  { href: "/app/contratante/historico", label: "Meus Serviços", short: "Serviços", icon: "clock", badge: "servico", also: ["/app/contratante/calendario", "/app/contratante/servico"] },
  { href: "/app/contratante/suporte", label: "Suporte", icon: "support" , badge: "ticket" },
  { href: "/app/contratante/perfil", label: "Perfil", icon: "user" },
];

export default async function ContratanteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireRole("contratante");
  // Fixly 16: quem aceitou uma versão anterior dos termos aceita a atual antes
  // de seguir. Só liga com os documentos completos (LEGAL_PRONTO).
  if (LEGAL_PRONTO && profile.terms_version !== LEGAL_VERSION) {
    return <AtualizacaoTermos versaoAnterior={profile.terms_version ?? null} />;
  }
  const app = await emModoApp();
  return (
    <div className="flex flex-col min-h-screen flex-1 bg-canvas">
      <UserNav items={ITEMS} name={profile.full_name} currentUserId={profile.id} modoApp={app} />
      <main className={`flex-1 max-w-5xl w-full mx-auto px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] ${app ? "" : "md:pb-6"}`}>
        {children}
      </main>
    </div>
  );
}
