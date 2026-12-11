/**
 * DOCUMENTOS JURÍDICOS DO FIXLY — o lugar único da versão e dos dados da empresa
 * ==============================================================================
 *
 * Os quatro documentos (Termos de Uso, Política de Privacidade, Política de
 * Cancelamento e Reembolso e Regulamento do Selo) vêm dos PDFs validados em
 * `Fixly/Documentos/` e são CONVERTIDOS, não redigitados: o texto de
 * `src/content/legal/v2.ts` é gerado por `scripts/legal/` e bate palavra por
 * palavra com o PDF (conferido na conversão). Nunca editar o texto à mão — muda
 * o PDF, regera, sobe a versão.
 *
 * O aceite é de um PACOTE: os quatro documentos se integram (Termos item 1 e
 * item 26), então o usuário aceita "a versão 2.0" de todos de uma vez, e é essa
 * versão que fica gravada em `aceites_legais` e em `profiles.terms_version`.
 *
 * Os campos entre colchetes nos PDFs ([RAZÃO SOCIAL], [CNPJ]…) são preenchidos
 * por `EMPRESA` abaixo. Enquanto houver campo vazio, `LEGAL_PRONTO` é false:
 * as páginas mostram o campo marcado como pendente e o pedido de re-aceite
 * para quem já tem conta NÃO é ligado (ninguém é chamado a aceitar documento
 * com lacuna).
 */

export const LEGAL_VERSION = "2.0";
/** Data de início de vigência da versão (preencher ao publicar), ISO yyyy-mm-dd. */
export const LEGAL_VIGENCIA: string | null = null;

/**
 * Identificação da empresa (Decreto 7.962/2013, art. 2º: razão social, CNPJ,
 * endereço e contato no site e no app) e lacunas dos documentos.
 * ⚠️ Preencher com o dono antes de publicar. `null` = pendente.
 */
export const EMPRESA: Record<string, string | null> = {
  "RAZÃO SOCIAL": null,
  CNPJ: null,
  "ENDEREÇO": null,
  "E-MAIL": "suporte@fixly.company",
  "CIDADE/UF": null,
  /** Termos 9.6 — prazo para analisar o acionamento da Garantia, em dias úteis */
  X: null,
  "NOME DO ENCARREGADO": null,
  "E-MAIL DO DPO": "privacidade@fixly.company",
  "NOME/E-MAIL": null, // Termos, rodapé: "Encarregado de Dados (DPO): [NOME/E-MAIL]" — montado abaixo
  "CAMINHO NO APP": "Perfil › Suporte, ou Perfil › Termos e políticas",
};
EMPRESA["NOME/E-MAIL"] =
  EMPRESA["NOME DO ENCARREGADO"] && EMPRESA["E-MAIL DO DPO"]
    ? `${EMPRESA["NOME DO ENCARREGADO"]} — ${EMPRESA["E-MAIL DO DPO"]}`
    : null;

export const LEGAL_PRONTO = Object.values(EMPRESA).every((v) => !!v) && !!LEGAL_VIGENCIA;

export type SlugLegal = "termos" | "privacidade" | "cancelamento" | "selo";

export const DOCUMENTOS: { slug: SlugLegal; titulo: string; curto: string; resumo: string }[] = [
  {
    slug: "termos",
    titulo: "Termos de Uso e Condições Gerais",
    curto: "Termos de Uso",
    resumo: "Regras de uso, pagamento retido, Garantia Fixly e responsabilidades.",
  },
  {
    slug: "privacidade",
    titulo: "Política de Privacidade",
    curto: "Política de Privacidade",
    resumo: "Quais dados coletamos, para quê, por quanto tempo e os seus direitos (LGPD).",
  },
  {
    slug: "cancelamento",
    titulo: "Política de Cancelamento e Reembolso",
    curto: "Política de Cancelamento",
    resumo: "Quanto volta e em quanto tempo, em cada etapa do serviço.",
  },
  {
    slug: "selo",
    titulo: "Regulamento do Selo Fixly",
    curto: "Regulamento do Selo",
    resumo: "Critérios para ganhar, manter e perder o Selo Fixly.",
  },
];

export const docPorSlug = (s: string) => DOCUMENTOS.find((d) => d.slug === s);

/** Link para um item: `linkItem("cancelamento", "3.2")` → /legal/cancelamento#item-3-2 */
export const linkItem = (doc: SlugLegal, item?: string) =>
  `/legal/${doc}${item ? `#item-${item.replace(/\./g, "-")}` : ""}`;

/** "Versão [X.X] — Vigente a partir de [DATA]" → valores reais (ou pendente). */
export function linhaVersao() {
  const data = LEGAL_VIGENCIA
    ? new Date(`${LEGAL_VIGENCIA}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })
    : null;
  return { versao: LEGAL_VERSION, vigencia: data };
}
