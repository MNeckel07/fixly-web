import Link from "next/link";
import { ArrowRight, FileText, History, ShieldCheck } from "lucide-react";
import { DOCUMENTOS, EMPRESA, linhaVersao } from "@/lib/legal";

export const metadata = { title: "Termos e políticas — Fixly" };

/**
 * Onde os documentos podem ser consultados a qualquer momento (Termos item 1:
 * "histórico de todas as versões, disponível para consulta na Plataforma").
 * Chega-se aqui pelo rodapé do site, pelo Perfil do app, pelo cadastro e pelos
 * links espalhados no fluxo (pagamento, cancelamento, Selo).
 */
export default function LegalIndex() {
  const { versao, vigencia } = linhaVersao();
  const campo = (k: string) => EMPRESA[k] ?? <span className="text-danger">[{k}]</span>;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Termos e políticas</h1>
        <p className="mt-1 text-sm text-gray">
          Versão {versao}
          {vigencia ? ` · vigente a partir de ${vigencia}` : ""}
        </p>
      </div>

      <ul className="space-y-3">
        {DOCUMENTOS.map((d) => (
          <li key={d.slug}>
            <Link
              href={`/legal/${d.slug}`}
              className="flex items-center gap-3 rounded-2xl border border-black/5 bg-white p-4 transition hover:border-primary/40"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-canvas text-ink">
                {d.slug === "selo" ? <ShieldCheck className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-snug text-ink">{d.titulo}</span>
                <span className="mt-0.5 block text-sm leading-snug text-gray">{d.resumo}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-gray-light" />
            </Link>
          </li>
        ))}
      </ul>

      <Link href="/legal/versoes/1.3" className="inline-flex items-center gap-2 text-sm font-medium text-primary-dark">
        <History className="h-4 w-4" /> Versões anteriores
      </Link>

      <section className="rounded-2xl border border-black/5 bg-white p-5 text-sm leading-6 text-gray">
        <h2 className="mb-2 font-semibold text-ink">Quem somos</h2>
        <p>
          {campo("RAZÃO SOCIAL")} · CNPJ {campo("CNPJ")}
          <br />
          {campo("ENDEREÇO")}
        </p>
        <p className="mt-2">Atendimento: {campo("E-MAIL")} · pelo app em Perfil › Suporte</p>
        <p className="mt-2">
          Encarregado de Dados (DPO): {campo("NOME DO ENCARREGADO")} — {campo("E-MAIL DO DPO")}
        </p>
      </section>
    </div>
  );
}
