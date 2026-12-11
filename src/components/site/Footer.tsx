import Link from "next/link";
import { Marca } from "@/components/site/Marca";
import { links } from "@/lib/site";
import { DOCUMENTOS, EMPRESA } from "@/lib/legal";

/**
 * Rodapé — e a única entrada dedicada ao PROFISSIONAL fora dos cartões.
 *
 * O item "Para profissionais" do menu levava para cá (`#profissionais`) e o
 * dono reclamou: "tá indo lá pro final" (Fixly 14, pág. 3). Hoje ele leva à
 * seção "Escolha o que você precisa hoje" (`#lados`), onde está o cartão do
 * profissional. O id continua aqui para links antigos não quebrarem.
 */
export function Footer() {
  const identificacao = [EMPRESA["RAZÃO SOCIAL"], EMPRESA.CNPJ && `CNPJ ${EMPRESA.CNPJ}`, EMPRESA["ENDEREÇO"], EMPRESA["E-MAIL"]]
    .filter(Boolean)
    .join(" · ");
  return (
    <footer id="profissionais" style={{ background: "#fff", borderTop: "1px solid #e4e7e4" }}>
      <div
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "36px clamp(16px,4vw,32px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 20,
          flexWrap: "wrap",
        }}
      >
        <a href="#topo" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Marca tamanhoTexto={19} alturaSimbolo={26} cor="#1f2329" />
        </a>

        <nav style={{ display: "flex", gap: 28, fontSize: 14, color: "#565d66" }}>
          <a href="#como-funciona" className="fx-rodape-link">
            Como funciona
          </a>
          <Link href={links.cadastroPrestador} className="fx-rodape-link">
            Sou profissional
          </Link>
          <Link href={links.login} className="fx-rodape-link">
            Entrar
          </Link>
        </nav>

        {/* #6b727a e não o #868d95 do design: sobre branco aquele dava 3,36:1 e
            reprovava no contraste (WCAG AA pede 4,5:1 para texto pequeno).
            Este dá 4,87:1 e é visualmente quase o mesmo cinza. */}
        <p style={{ margin: 0, fontSize: 12.5, color: "#6b727a" }}>© 2026 Fixly</p>
      </div>

      {/* Termos e políticas + identificação da empresa (Decreto 7.962/2013,
          art. 2º: razão social, CNPJ, endereço e contato no site). */}
      <div
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "0 clamp(16px,4vw,32px) 32px",
          display: "flex",
          flexWrap: "wrap",
          gap: "8px 20px",
          fontSize: 12.5,
          color: "#6b727a",
        }}
      >
        {DOCUMENTOS.map((d) => (
          <Link key={d.slug} href={`/legal/${d.slug}`} className="fx-rodape-link">
            {d.curto}
          </Link>
        ))}
        {identificacao && <span style={{ flexBasis: "100%" }}>{identificacao}</span>}
      </div>
    </footer>
  );
}
