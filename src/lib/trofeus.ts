/**
 * Catálogo dos troféus do prestador — espelho do `trofeus.json` do pacote
 * "fixly-trofeus" (Ideia do Projeto/fixly-trofeus).
 *
 * ⚠️ QUEM CONCEDE É O BANCO (0046_trofeus.sql → `fixly_conceder_trofeus`).
 * Esta lista só descreve e desenha; os ids e marcos têm que bater com o
 * CHECK da tabela `trofeus_conquistados`.
 */

export type SerieTrofeu = "servicos" | "tempo";

export type Trofeu = {
  id: string;
  serie: SerieTrofeu;
  marco: number;
  nome: string;
  acabamento: string;
};

export const TROFEUS: Trofeu[] = [
  { id: "servicos-10", serie: "servicos", marco: 10, nome: "Começo de obra", acabamento: "Bronze" },
  { id: "servicos-50", serie: "servicos", marco: 50, nome: "Mão na massa", acabamento: "Prata" },
  { id: "servicos-100", serie: "servicos", marco: 100, nome: "Profissional de confiança", acabamento: "Ouro Fixly" },
  { id: "servicos-500", serie: "servicos", marco: 500, nome: "Referência Fixly", acabamento: "Grafite e ouro" },
  { id: "servicos-1000", serie: "servicos", marco: 1000, nome: "Lenda Fixly", acabamento: "Ouro Fixly com louros" },
  { id: "tempo-1-ano", serie: "tempo", marco: 1, nome: "1 ano de Fixly", acabamento: "Prata" },
  { id: "tempo-5-anos", serie: "tempo", marco: 5, nome: "5 anos de Fixly", acabamento: "Ouro Fixly" },
  { id: "tempo-10-anos", serie: "tempo", marco: 10, nome: "10 anos de Fixly", acabamento: "Ouro Fixly com louros" },
];

export const SERIES: { id: SerieTrofeu; nome: string }[] = [
  { id: "servicos", nome: "Serviços concluídos" },
  { id: "tempo", nome: "Tempo de Fixly" },
];

export const trofeuPorId = (id: string) => TROFEUS.find((t) => t.id === id);

export const icone = (id: string) => `/trofeus/icone/${id}.webp`;
export const iconeBloqueado = (id: string) => `/trofeus/bloqueado/${id}.webp`;
export const imagemGrande = (id: string) => `/trofeus/grande/${id}.webp`;
export const modelo3d = (id: string) => `/trofeus/3d/${id}.glb`;

const anos = (n: number) => (n === 1 ? "1 ano" : `${n} anos`);

/** O que falta para ganhar — texto da peça bloqueada. */
export function regra(t: Trofeu) {
  return t.serie === "servicos"
    ? `Ganho ao concluir ${t.marco} serviços`
    : `Ganho ao completar ${anos(t.marco)} de Fixly`;
}

/** Textos da comemoração (os mesmos sugeridos no LEIA-ME para a notificação). */
export function mensagemConquista(t: Trofeu) {
  return {
    titulo: `Novo troféu: ${t.nome}!`,
    texto:
      t.serie === "servicos"
        ? `Você concluiu ${t.marco} serviços na Fixly. Obrigado por cada trabalho bem feito.`
        : `Hoje você completa ${anos(t.marco)} com a Fixly. Obrigado pela parceria.`,
  };
}

/** Anos completos desde a aprovação, contados no fuso de São Paulo (igual ao banco). */
export function anosDesde(aprovadoEm: string | null, agora = new Date()) {
  if (!aprovadoEm) return 0;
  const dia = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d).split("-").map(Number);
  const [a1, m1, d1] = dia(new Date(aprovadoEm));
  const [a2, m2, d2] = dia(agora);
  let n = a2 - a1;
  if (m2 < m1 || (m2 === m1 && d2 < d1)) n--;
  return Math.max(0, n);
}

/** Próximo troféu de uma série, com o progresso até ele. */
export function proximo(serie: SerieTrofeu, ganhos: Set<string>, valor: number) {
  const lista = TROFEUS.filter((t) => t.serie === serie).sort((a, b) => a.marco - b.marco);
  const alvo = lista.find((t) => !ganhos.has(t.id));
  if (!alvo) return null;
  const pct = Math.min(1, Math.max(0, valor / alvo.marco));
  return { trofeu: alvo, valor: Math.min(valor, alvo.marco), pct };
}

/**
 * Os 2 troféus do card "Ver premiações do perfil" (Fixly 16, item 2).
 * Primeiro os que o prestador marcou como destaque (coluna `destaque`, 0047);
 * se marcou menos de 2 — ou a 0047 ainda não está no banco —, completa com os
 * de maior peso: o maior da série de serviços, depois o maior de tempo.
 */
export const MAX_DESTAQUES = 2;
export function destaquesDoPerfil<T extends { trofeu_id: string; destaque?: boolean | null }>(ganhos: T[]): T[] {
  const ordem = (id: string) => {
    const t = trofeuPorId(id);
    if (!t) return -1;
    return (t.serie === "servicos" ? 100 : 0) + TROFEUS.indexOf(t);
  };
  const escolhidos = ganhos.filter((g) => g.destaque).slice(0, MAX_DESTAQUES);
  const resto = ganhos
    .filter((g) => !escolhidos.includes(g) && trofeuPorId(g.trofeu_id))
    .sort((a, b) => ordem(b.trofeu_id) - ordem(a.trofeu_id));
  return [...escolhidos, ...resto].slice(0, MAX_DESTAQUES);
}
