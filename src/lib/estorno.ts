/**
 * ESTORNO PELO PAINEL — a conta, em função pura (a mesma na tela e no servidor).
 *
 * • O máximo é o que ainda está sob custódia: adiantamento já liberado saiu por
 *   decisão do cliente e quem devolve é o profissional (Cancelamento, 3.5).
 * • Estorno parcial = abatimento proporcional do preço (Cancelamento, 8): o
 *   líquido do profissional cai na mesma proporção, e a comissão também.
 */
export type PagamentoEstornavel = {
  /** Total cobrado do cliente. */
  amount: number;
  provider_net: number;
  advance_amount: number;
  advance_released_at: string | null;
};

export type ContaEstorno = {
  maximo: number;
  estorno: number;
  integral: boolean;
  /** O que não volta ao cliente. */
  retido: number;
  /** Total do profissional neste serviço, já contando o que foi adiantado. */
  liquidoProfissional: number;
  adiantado: number;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function contaDoEstorno(p: PagamentoEstornavel, valor: number): ContaEstorno {
  const total = Number(p.amount) || 0;
  const adiantado = p.advance_released_at ? Math.min(Number(p.advance_amount) || 0, total) : 0;
  const maximo = round2(total - adiantado);
  const estorno = Math.min(Math.max(round2(valor), 0), maximo);
  return {
    maximo,
    estorno,
    integral: maximo > 0 && estorno >= maximo,
    retido: round2(total - estorno),
    liquidoProfissional: total > 0 ? round2((Number(p.provider_net) || 0) * (1 - estorno / total)) : 0,
    adiantado: round2(adiantado),
  };
}

/** "1.234,56", "1234,56" ou "1234.56" → 1234.56. `null` se não for um valor. */
export function lerValorBR(texto: string): number | null {
  const t = texto.replace(/[R$\s]/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) || /^\d+(,\d{1,2})?$/.test(t)) {
    return Number(t.replace(/\./g, "").replace(",", "."));
  }
  return /^\d+\.\d{1,2}$/.test(t) ? Number(t) : null;
}
