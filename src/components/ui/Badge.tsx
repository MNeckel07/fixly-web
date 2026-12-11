const tones: Record<string, string> = {
  pendente: "bg-warning/10 text-warning",
  aprovado: "bg-success/10 text-success",
  reprovado: "bg-danger/10 text-danger",
  buscando: "bg-info/10 text-info",
  /**
   * VERDE, e não azul como "Buscando" (Fixly 12). Os dois estados são vizinhos
   * na mesma lista e viviam com a mesma cor, então o olho não achava onde havia
   * decisão a tomar. "Buscando" é espera; proposta recebida é a vez do cliente.
   */
  proposta_enviada: "bg-success/10 text-success",
  aceito: "bg-primary/15 text-primary-dark",
  a_caminho: "bg-primary/15 text-primary-dark",
  em_andamento: "bg-primary/15 text-primary-dark",
  concluido: "bg-success/10 text-success",
  cancelado: "bg-gray/10 text-gray",
  retido: "bg-warning/10 text-warning",
  liberado: "bg-success/10 text-success",
  neutral: "bg-black/[0.05] text-gray",
};

const labels: Record<string, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  reprovado: "Reprovado",
  buscando: "Buscando",
  proposta_enviada: "Proposta recebida",
  aceito: "Aceito",
  a_caminho: "A caminho",
  em_andamento: "Em andamento",
  concluido: "Concluído",
  cancelado: "Cancelado",
  retido: "Pagamento retido",
  liberado: "Liberado",
};

/**
 * `count` só faz sentido em "Proposta recebida": com duas ou mais propostas na
 * mão, o rótulo no singular escondia que havia escolha a fazer ("aqui quando
 * tem mais de uma podia aparecer, propostas recebidas (X)").
 */
export function Badge({ status, count }: { status: string; count?: number }) {
  const tone = tones[status] ?? tones.neutral;
  const base = labels[status] ?? status;
  const label =
    status === "proposta_enviada" && (count ?? 0) > 1 ? `Propostas recebidas (${count})` : base;
  return (
    <span
      // Fixly 16, item 6: dentro de um flex o selo encolhia e quebrava em 2
      // linhas ("Proposta / recebida"), alinhado à direita. Etiqueta nunca
      // quebra nem encolhe: tem o tamanho do texto.
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] sm:text-xs font-semibold leading-none ${tone}`}
    >
      {label}
    </span>
  );
}
