import Link from "next/link";
import { redirect } from "next/navigation";
import { Zap, HardHat, UsersRound, Building2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { Badge } from "@/components/ui/Badge";
import { CategoryIcon } from "@/components/ui/icons";
import { CategoryBrowser } from "@/components/contratante/CategoryBrowser";
import { UnreadBadge } from "@/components/chat/UnreadBadge";
import { AutoRefresh } from "@/components/ui/AutoRefresh";
import { brl } from "@/lib/pricing";
import type { ServiceCategory } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ContratanteHome() {
  const supabase = await createClient();
  const { userId, profile } = await getProfile();
  if (!profile) redirect("/login");

  const { data: cats } = await supabase
    .from("service_categories")
    .select("*")
    .eq("hidden", false)
    .order("featured", { ascending: false })
    .order("name");
  const categories = (cats as ServiceCategory[]) ?? [];

  const { data: active } = await supabase
    .from("service_requests")
    .select("id, description, status, estimated_price, provider_id, category:service_categories(name, slug)")
    .eq("client_id", userId!)
    .not("status", "in", "(concluido,cancelado)")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const activeCat = active
    ? Array.isArray(active.category)
      ? active.category[0]
      : active.category
    : null;

  let activeConvId: string | null = null;
  if (active?.provider_id) {
    const { data } = await supabase.rpc("start_service_chat", { p_request_id: active.id });
    activeConvId = (data as string) ?? null;
  }

  return (
    <div className="space-y-8">
      {/* o andamento do serviço ativo se atualiza sozinho */}
      <AutoRefresh seconds={20} />

      {/* Hero */}
      <section className="rounded-3xl bg-ink text-white p-7 relative overflow-hidden">
        <div className="absolute -top-16 -right-10 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
        <p className="text-white/60">Olá, {profile?.full_name.split(" ")[0]}</p>
        <h1 className="text-2xl font-bold mt-1 max-w-sm relative">
          Qual serviço você precisa resolver hoje?
        </h1>
      </section>

      {/* Pontos de entrada */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <EntryCard href="/app/contratante/solicitar?modo=express" icon={Zap} title="Express" desc="Preciso agora — um profissional vai em minutos para resolver" tone="bg-primary/10 text-primary-dark" />
        <EntryCard href="/app/contratante/solicitar?modo=orcamento" icon={HardHat} title="Solicitar serviço" desc="Reforma ou orçamento com visita técnica — receba propostas" tone="bg-warning/10 text-warning" />
        <EntryCard href="/app/contratante/profiler" icon={UsersRound} title="Pesquisar Profiler" desc="Veja o portfólio dos profissionais" tone="bg-success/10 text-success" />
        <EntryCard href="/app/contratante/empreiteiros" icon={Building2} title="Empreiteiros" desc="Quero achar um empreiteiro para minha obra" tone="bg-ink/5 text-ink" />
      </section>

      {/* Serviço ativo */}
      {active && (
        <Link
          href={`/app/contratante/servico/${active.id}`}
          className="relative flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4 sm:p-5 hover:bg-primary/10 transition"
        >
          {activeConvId && (
            <span className="absolute -top-2 -right-2">
              <UnreadBadge conversationId={activeConvId} currentUserId={userId!} />
            </span>
          )}
          {/* min-w-0 + truncate: o título cede espaço e a etiqueta fica inteira
              numa linha (Fixly 16, item 6) */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-ink">
              <CategoryIcon slug={activeCat?.slug} className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-ink leading-snug text-balance">{activeCat?.name ?? "Serviço"} em andamento</p>
              <p className="text-sm text-gray truncate">{active.description}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <Badge status={active.status} />
            {active.estimated_price && (
              <p className="text-sm text-ink font-semibold mt-1">{brl(active.estimated_price)}</p>
            )}
          </div>
        </Link>
      )}

      {/* Categorias */}
      <CategoryBrowser categories={categories} />
    </div>
  );
}

function EntryCard({
  href,
  icon: Icon,
  title,
  desc,
  tone,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  desc: string;
  tone: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-2xl border border-black/5 bg-white p-5 hover:shadow-[0_8px_28px_-12px_rgba(31,35,41,0.25)] hover:-translate-y-0.5 transition-all"
    >
      <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}>
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <p className="font-semibold text-ink mt-3">{title}</p>
      <p className="text-xs text-gray-light mt-0.5 leading-snug">{desc}</p>
    </Link>
  );
}
