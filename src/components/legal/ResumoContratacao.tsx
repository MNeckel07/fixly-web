import Link from "next/link";
import { Lock, Clock, Undo2, ShieldCheck, ShieldOff, Wallet } from "lucide-react";
import { linkItem } from "@/lib/legal";

/**
 * RESUMO DA CONTRATAÇÃO — Decreto 7.962/2013, art. 4º, I: "apresentar ao
 * consumidor, antes da contratação, um sumário do contrato com ênfase nas
 * cláusulas que limitam direitos" (FIXly_Pontos_em_Aberto, "Exigências legais").
 *
 * Fica logo acima do botão de pagar. Cada linha é a cláusula dos documentos
 * vigentes, com o item entre parênteses e o link para o texto completo — não
 * é regra nova, é o contrato dito curto. O aceite (com IP e dispositivo) é
 * gravado pelo servidor quando a pessoa paga (`registrarAceite("contratacao")`).
 */
export function ResumoContratacao({
  urgente,
  garantia,
  adiantamentoPct,
}: {
  urgente: boolean;
  /** Selo Fixly ativo + nota ≥ 4,5 no momento da contratação (Termos 9.2) */
  garantia: boolean;
  adiantamentoPct: number;
}) {
  const linhas: { Icon: typeof Lock; texto: React.ReactNode; href: string; forte?: boolean }[] = [
    {
      Icon: Lock,
      texto: "O valor fica retido e só é liberado ao profissional quando você aprovar o serviço.",
      href: linkItem("termos", "10.2"),
    },
    {
      Icon: Clock,
      texto: (
        <>
          Você tem <b>7 dias</b> após o profissional registrar a conclusão para aprovar ou reportar um problema. Sem
          resposta, o serviço é aprovado e o pagamento é liberado.
        </>
      ),
      href: linkItem("termos", "6"),
      forte: true,
    },
    {
      Icon: Undo2,
      texto: urgente ? (
        <>
          Express: cancelamento grátis nos <b>5 primeiros minutos</b>. Depois, retenção de 30% após o aceite e de 50% após o
          deslocamento.
        </>
      ) : (
        <>
          Cancelar após o aceite do profissional retém <b>30%</b>; após o deslocamento, <b>50%</b>. Direito de
          arrependimento: 7 dias, com reembolso integral se o serviço não tiver começado.
        </>
      ),
      href: urgente ? linkItem("cancelamento", "6") : linkItem("cancelamento", "2"),
      forte: true,
    },
    garantia
      ? {
          Icon: ShieldCheck,
          texto: (
            <>
              Profissional com Selo Fixly: conta com a <b>Garantia Fixly</b> (correção do defeito ou reembolso de 30%),
              acionada em até 7 dias após a aprovação.
            </>
          ),
          href: linkItem("termos", "9"),
        }
      : {
          Icon: ShieldOff,
          texto: "Profissional sem o Selo Fixly: este serviço não conta com a Garantia Fixly. Seus direitos do Código de Defesa do Consumidor continuam valendo.",
          href: linkItem("termos", "9.2"),
          forte: true,
        },
  ];
  if (adiantamentoPct > 0) {
    linhas.push({
      Icon: Wallet,
      texto: (
        <>
          <b>{adiantamentoPct}%</b> vai ao profissional como adiantamento ao contratar: esse valor deixa de ficar retido e
          não é coberto pela Garantia.
        </>
      ),
      href: linkItem("termos", "10.3"),
      forte: true,
    });
  }

  return (
    <section aria-labelledby="resumo-contratacao" className="mb-4 rounded-xl border border-black/10 p-4">
      <h3 id="resumo-contratacao" className="text-sm font-semibold text-ink">
        Resumo da contratação
      </h3>
      <ul className="mt-3 space-y-2.5">
        {linhas.map(({ Icon, texto, href, forte }, i) => (
          <li key={i} className="flex gap-2.5">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${forte ? "text-primary-dark" : "text-gray-light"}`} />
            <p className="text-[15px] leading-6 text-ink/90">
              {texto}{" "}
              <Link href={href} target="_blank" className="whitespace-nowrap text-gray-light underline underline-offset-2">
                ver regra
              </Link>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-black/5 pt-3 text-[13px] leading-5 text-gray">
        Ao pagar, você concorda com os{" "}
        <Link href="/legal/termos" target="_blank" className="font-medium text-ink underline underline-offset-2">
          Termos de Uso
        </Link>{" "}
        e a{" "}
        <Link href="/legal/cancelamento" target="_blank" className="font-medium text-ink underline underline-offset-2">
          Política de Cancelamento
        </Link>
        .
      </p>
    </section>
  );
}
