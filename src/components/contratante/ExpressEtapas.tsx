import { Check, CreditCard, Car, Hammer, PartyPopper } from "lucide-react";

/**
 * ACOMPANHAMENTO DO EXPRESS EM ETAPAS — o "módulo iFood" (Fixly 15, pág. 7:
 * "conferir o express se vamos fazer módulo iFood ou colocar o mapa pra ficar
 * atualizando"). Resposta: os DOIS, porque fazem coisas diferentes. O mapa ao
 * vivo (0044) responde "onde ele está"; as etapas respondem "em que pé está",
 * inclusive quando o GPS não vem (app fechado, celular sem sinal).
 *
 * Cada etapa usa um carimbo que o banco JÁ grava — nada novo:
 *   pago        accepted_at   (o Express só sai depois do pagamento)
 *   a caminho   departed_at
 *   chegou      started_at    ("Cheguei / Iniciar serviço")
 *   pronto      provider_done_at
 */
type Props = {
  status: string;
  acceptedAt: string | null;
  departedAt: string | null;
  startedAt: string | null;
  doneAt: string | null;
};

const hora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : null;

export function ExpressEtapas({ status, acceptedAt, departedAt, startedAt, doneAt }: Props) {
  const pago = ["a_caminho", "em_andamento", "concluido"].includes(status);
  const etapas = [
    { rotulo: "Pago", Icone: CreditCard, feito: pago, quando: hora(acceptedAt) },
    { rotulo: "A caminho", Icone: Car, feito: !!departedAt || ["a_caminho", "em_andamento", "concluido"].includes(status), quando: hora(departedAt) },
    { rotulo: "Chegou", Icone: Hammer, feito: !!startedAt || ["em_andamento", "concluido"].includes(status), quando: hora(startedAt) },
    { rotulo: "Pronto", Icone: PartyPopper, feito: !!doneAt || status === "concluido", quando: hora(doneAt) },
  ];
  const atual = etapas.findIndex((e) => !e.feito);

  return (
    <ol className="grid grid-cols-4 gap-1" aria-label="Andamento do Express">
      {etapas.map((e, i) => {
        const agora = i === atual;
        return (
          <li key={e.rotulo} className="flex flex-col items-center text-center">
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "invisible" : e.feito || agora ? "bg-primary" : "bg-black/10"}`} />
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${
                  e.feito
                    ? "border-primary bg-primary text-ink"
                    : agora
                      ? "border-primary bg-white text-primary-dark animate-pulse"
                      : "border-black/10 bg-white text-gray-light"
                }`}
              >
                {e.feito ? <Check className="h-4 w-4" strokeWidth={3} /> : <e.Icone className="h-4 w-4" />}
              </span>
              <span className={`h-0.5 flex-1 ${i === etapas.length - 1 ? "invisible" : etapas[i + 1].feito ? "bg-primary" : "bg-black/10"}`} />
            </div>
            <span className={`mt-1.5 text-[12px] font-semibold ${e.feito || agora ? "text-ink" : "text-gray-light"}`}>{e.rotulo}</span>
            <span className="text-[11px] text-gray-light h-4">{e.quando ?? (agora ? "agora" : "")}</span>
          </li>
        );
      })}
    </ol>
  );
}
