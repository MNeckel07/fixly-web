import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { carregarAgenda } from "@/lib/agendaServidor";
import { Calendario } from "@/components/agenda/Calendario";
import { Abas, ABAS_CONTRATANTE } from "@/components/agenda/Abas";

export const dynamic = "force-dynamic";

/** Aba Calendário (Fixly Calendar, pág. 2–3). */
export default async function CalendarioPage() {
  const { userId } = await getProfile();
  if (!userId) redirect("/login");
  const supabase = await createClient();
  const { eventos, indisponiveis } = await carregarAgenda(supabase, userId, "contratante");

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-ink mb-3">Meus Serviços</h1>
      <Abas itens={ABAS_CONTRATANTE} ativa="/app/contratante/calendario" />
      <Calendario eventos={eventos} indisponiveis={indisponiveis} currentUserId={userId} podeBloquear={false} />
    </div>
  );
}
