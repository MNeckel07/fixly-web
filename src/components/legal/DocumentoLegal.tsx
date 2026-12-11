import { Fragment } from "react";
import { EMPRESA } from "@/lib/legal";

/**
 * Renderiza um documento jurídico (Markdown simples gerado do PDF validado).
 *
 * Função pura, sem hook: serve tanto na página `/legal/...` (servidor) quanto
 * dentro do modal do cadastro (cliente).
 *
 * Forma exigida por lei e seguida aqui:
 *  • CDC art. 54 §3º — contrato de adesão em fonte não inferior ao corpo 12:
 *    o corpo é 16 px (≈ 12 pt).
 *  • CDC art. 54 §4º — cláusula que limita direito com destaque: o que é negrito
 *    no PDF vira um bloco com fio lateral e fundo, impossível de passar batido.
 *  • Tabelas: em tela estreita cada linha vira um cartão "rótulo: valor"
 *    (uma tabela de 5 colunas a 390 px é ilegível).
 */
export function DocumentoLegal({ md, compacto = false }: { md: string; compacto?: boolean }) {
  const blocos = parse(md);
  return (
    <div className={`legal-doc text-ink ${compacto ? "text-[15px]" : "text-base"} leading-7`}>
      {blocos.map((b, i) => {
        switch (b.t) {
          case "h2":
            return (
              <h2 key={i} id={ancora(b.s)} className="scroll-mt-24 mt-10 first:mt-0 mb-3 text-xl font-bold text-ink">
                {inline(b.s)}
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} id={ancora(b.s)} className="scroll-mt-24 mt-6 mb-2 text-base font-semibold text-ink">
                {inline(b.s)}
              </h3>
            );
          case "ul":
            return (
              <ul key={i} className="my-3 space-y-2 pl-5 list-disc marker:text-primary-dark">
                {b.itens.map((it, k) => (
                  <li key={k} className="pl-1">
                    {inline(it)}
                  </li>
                ))}
              </ul>
            );
          case "destaque":
            return (
              <p key={i} className="my-4 rounded-r-xl border-l-4 border-primary bg-primary/10 px-4 py-3 font-semibold">
                {inline(b.s)}
              </p>
            );
          case "tabela":
            return <Tabela key={i} cab={b.cab} linhas={b.linhas} />;
          default:
            return (
              <p key={i} className="my-3 text-ink/90">
                {inline(b.s)}
              </p>
            );
        }
      })}
    </div>
  );
}

function Tabela({ cab, linhas }: { cab: string[]; linhas: string[][] }) {
  return (
    <>
      {/* celular: cartões */}
      <div className="my-4 space-y-3 sm:hidden">
        {linhas.map((l, i) => (
          <dl key={i} className="rounded-xl border border-black/10 bg-white p-4">
            <dt className="sr-only">{cab[0]}</dt>
            <dd className="font-semibold text-ink">{inline(l[0])}</dd>
            {cab.slice(1).map((c, k) => (
              <Fragment key={k}>
                <dt className="mt-2 text-xs font-medium uppercase tracking-wide text-gray-light">{c}</dt>
                <dd className="text-[15px] leading-6">{inline(l[k + 1] ?? "")}</dd>
              </Fragment>
            ))}
          </dl>
        ))}
      </div>
      {/* tela larga: tabela */}
      <div className="my-4 hidden overflow-hidden rounded-xl border border-black/10 sm:block">
        <table className="w-full border-collapse text-left text-[15px] leading-6">
          <thead className="bg-black/[0.03]">
            <tr>
              {cab.map((c, i) => (
                <th key={i} className="px-3 py-2 font-semibold align-bottom">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} className="border-t border-black/5 align-top">
                {l.map((c, k) => (
                  <td key={k} className={`px-3 py-2 ${k === 0 ? "font-medium" : ""}`}>
                    {inline(c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

type Bloco =
  | { t: "h2" | "h3" | "p" | "destaque"; s: string }
  | { t: "ul"; itens: string[] }
  | { t: "tabela"; cab: string[]; linhas: string[][] };

function parse(md: string): Bloco[] {
  const out: Bloco[] = [];
  const linhas = md.split("\n");
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i].trim();
    if (!l) continue;
    if (l.startsWith("## ")) out.push({ t: "h2", s: l.slice(3) });
    else if (l.startsWith("### ")) out.push({ t: "h3", s: l.slice(4) });
    else if (l.startsWith("- ")) {
      const ult = out[out.length - 1];
      if (ult?.t === "ul") ult.itens.push(l.slice(2));
      else out.push({ t: "ul", itens: [l.slice(2)] });
    } else if (l.startsWith("|")) {
      const cel = (x: string) => x.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const cab = cel(l);
      const corpo: string[][] = [];
      i += 2; // pula a linha |---|
      while (i < linhas.length && linhas[i].trim().startsWith("|")) corpo.push(cel(linhas[i++]));
      i--;
      out.push({ t: "tabela", cab, linhas: corpo });
    } else if (/^\*\*[^*]+\*\*$/.test(l)) out.push({ t: "destaque", s: l.slice(2, -2) });
    else out.push({ t: "p", s: l });
  }
  return out;
}

/** "9.6. Prazo e procedimento" → "item-9-6" (é o que `linkItem` aponta) */
function ancora(titulo: string) {
  const m = titulo.match(/^(\d+(?:\.\d+)*)\.?\s/);
  return m ? `item-${m[1].replace(/\./g, "-")}` : undefined;
}

/** **negrito** e [CAMPO] (preenchido por EMPRESA; vazio = marcado como pendente) */
function inline(s: string) {
  const partes = s.split(/(\*\*[^*]+\*\*|\[[^\]]{1,40}\])/g);
  return partes.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
    const m = p.match(/^\[([^\]]+)\]$/);
    if (m && m[1] in EMPRESA) {
      const v = EMPRESA[m[1]];
      return v ? (
        <Fragment key={i}>{v}</Fragment>
      ) : (
        <mark key={i} className="rounded bg-danger/10 px-1 text-danger" title="Campo a preencher antes da publicação">
          [{m[1]}]
        </mark>
      );
    }
    return <Fragment key={i}>{p}</Fragment>;
  });
}

/** Sumário (itens de 1º nível) para o índice da página. */
export function sumario(md: string) {
  return md
    .split("\n")
    .filter((l) => l.startsWith("## "))
    .map((l) => {
      const t = l.slice(3).trim();
      return { titulo: t, id: ancora(t) ?? "" };
    });
}
