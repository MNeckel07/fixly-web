/**
 * CONFLITO DE HORÁRIO — contas puras da agenda (Fixly 16 – Pendências, item 2).
 *
 * Sem import nenhum de propósito: o navegador (compositor e calendário), o
 * servidor (`agenda.actions.ts`) e o teste (`scripts/checks/agenda-conflito.test.ts`)
 * usam exatamente a mesma regra.
 *
 * Encostar não é conflito: um serviço das 8h às 10h e outro das 10h às 12h cabem.
 */
export type Intervalo = { inicio: number; fim: number };

export function intervaloDe(inicio: string, duracaoMin: number): Intervalo {
  const t = new Date(inicio).getTime();
  return { inicio: t, fim: t + duracaoMin * 60_000 };
}

export const sobrepoe = (a: Intervalo, b: Intervalo) => a.inicio < b.fim && b.inicio < a.fim;

/** O primeiro intervalo de `ocupados` que bate com `alvo` (ou undefined). */
export function choqueCom<T extends Intervalo>(alvo: Intervalo, ocupados: T[]): T | undefined {
  return ocupados.find((o) => sobrepoe(alvo, o));
}

/** Duração mínima DESENHADA: o bloco tem altura mínima, então 15 min ocupam meia hora na tela. */
const MIN_VISUAL_MS = 30 * 60_000;

export type Faixa = { coluna: number; colunas: number };

/**
 * Lado a lado, como no Google Agenda: os blocos que se cruzam (direta ou
 * indiretamente) dividem a largura do dia; quem não cruza com ninguém fica com
 * a largura inteira. Devolve a faixa de cada item, na ordem recebida.
 */
export function ladoALado(itens: Intervalo[]): Faixa[] {
  const ord = itens
    .map((x, i) => ({ i, inicio: x.inicio, fim: Math.max(x.fim, x.inicio + MIN_VISUAL_MS) }))
    .sort((a, b) => a.inicio - b.inicio || b.fim - a.fim || a.i - b.i);
  const faixas: Faixa[] = itens.map(() => ({ coluna: 0, colunas: 1 }));

  let grupo: number[] = [];
  let fimDasColunas: number[] = [];
  let fimDoGrupo = -Infinity;
  const fechar = () => {
    for (const i of grupo) faixas[i].colunas = fimDasColunas.length;
    grupo = [];
    fimDasColunas = [];
  };
  for (const e of ord) {
    if (e.inicio >= fimDoGrupo) {
      fechar();
      fimDoGrupo = -Infinity;
    }
    let c = fimDasColunas.findIndex((f) => f <= e.inicio);
    if (c < 0) c = fimDasColunas.length;
    fimDasColunas[c] = e.fim;
    faixas[e.i].coluna = c;
    grupo.push(e.i);
    fimDoGrupo = Math.max(fimDoGrupo, e.fim);
  }
  fechar();
  return faixas;
}
