import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { anosDesde } from "@/lib/trofeus";
import { meusTrofeus } from "@/lib/trofeusServidor";
import { VitrineDeTrofeus } from "@/components/trofeus/VitrineDeTrofeus";
import { EscolherDestaques } from "@/components/trofeus/EscolherDestaques";

export const dynamic = "force-dynamic";
export const metadata = { title: "Conquistas" };

export default async function ConquistasPage() {
  await requireRole("prestador");
  const supabase = await createClient();
  const { ganhos, servicos, aprovadoEm } = await meusTrofeus(supabase);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/app/prestador/profiler" className="so-site mb-3 inline-flex items-center gap-1.5 text-sm text-gray hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Profiler
      </Link>
      <h1 className="mb-5 text-2xl font-bold text-ink">Conquistas</h1>
      <VitrineDeTrofeus ganhos={ganhos} servicos={servicos} anos={anosDesde(aprovadoEm)} />
      <div className="mt-6">
        <EscolherDestaques ganhos={ganhos} />
      </div>
    </div>
  );
}
