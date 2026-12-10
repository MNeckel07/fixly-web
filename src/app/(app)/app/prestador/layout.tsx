import { requireRole } from "@/lib/auth";
import { UserNav, type NavItem } from "@/components/shell/UserNav";
import { createClient } from "@/lib/supabase/server";
import { trofeusNaoVistos } from "@/lib/trofeusServidor";
import { ComemoracaoTrofeus } from "@/components/trofeus/ComemoracaoTrofeus";

const ITEMS: NavItem[] = [
  { href: "/app/prestador", label: "Pedidos", icon: "inbox" },
  { href: "/app/prestador/trabalho", label: "Trabalho", icon: "wrench", badge: "servico" },
  { href: "/app/prestador/ganhos", label: "Ganhos", icon: "wallet" },
  { href: "/app/prestador/profiler", label: "Profiler", icon: "profiler" },
  { href: "/app/prestador/suporte", label: "Suporte", icon: "support", badge: "ticket" },
  { href: "/app/prestador/perfil", label: "Perfil", icon: "user" },
];

export default async function PrestadorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireRole("prestador");
  const novosTrofeus = await trofeusNaoVistos(await createClient());
  return (
    <div className="flex flex-col min-h-screen flex-1 bg-canvas">
      <UserNav items={ITEMS} name={profile.full_name} currentUserId={profile.id} />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-6">
        {children}
      </main>
      {novosTrofeus.length > 0 && <ComemoracaoTrofeus ids={novosTrofeus.map((t) => t.trofeu_id)} />}
    </div>
  );
}
