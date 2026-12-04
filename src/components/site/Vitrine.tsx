import Link from "next/link";
import { APP_ORIGIN } from "@/lib/site";
import { SELO_MIN_NOTA, SELO_MIN_SERVICOS } from "@/lib/reputation";

/**
 * VITRINE — Profiler, Empreiteiros, pagamento protegido e Selo Fixly
 * (Fixly 14, pág. 1).
 *
 * O dono pediu: "tenha seu próprio perfil" com um celular mostrando o perfil
 * rolando "desde a descrição até a avaliação"; embaixo os empreiteiros, com o
 * celular do outro lado; uma parte sobre pagamento protegido; uma curtinha do
 * selo; e tudo com um botão que abre os perfis SEM login (`/profissionais`).
 *
 * ⚠️ OS CELULARES SÃO ILUSTRAÇÃO, não print: nada de nome, nota ou depoimento
 * inventado (a mesma regra dos dados estruturados da página: prova social
 * falsa é má-fé). Os textos do perfil aparecem como barras, e o rótulo
 * "ilustração" fica à vista.
 *
 * Estática como o resto da landing: o rolar do perfil é `@keyframes` em
 * `globals-site.css` (`fx-rolar`), desligado por `prefers-reduced-motion`.
 */

const TINTA = "#1f2329";
const CINZA = "#565d66";
const AMARELO = "#ffc107";
const AMBAR = "#7a5600";

function Destaque({ children }: { children: React.ReactNode }) {
  return (
    <span
      style={{
        fontFamily: "var(--font-caveat), cursive",
        fontWeight: 700,
        fontSize: "1.24em",
        lineHeight: 0.8,
        color: AMBAR,
        letterSpacing: 0,
        display: "inline-block",
        transform: "rotate(-3deg)",
        padding: "0 4px",
      }}
    >
      {children}
    </span>
  );
}

function Rotulo({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        margin: 0,
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        color: AMBAR,
      }}
    >
      {children}
    </p>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return (
    <h2
      style={{
        margin: "10px 0 0",
        fontSize: "clamp(26px,3.2vw,38px)",
        lineHeight: 1.15,
        fontWeight: 800,
        letterSpacing: "-0.025em",
        color: TINTA,
        maxWidth: "16ch",
        textWrap: "balance",
      }}
    >
      {children}
    </h2>
  );
}

function Texto({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ margin: "16px 0 0", maxWidth: 460, fontSize: "clamp(14px,1.6vw,16.5px)", lineHeight: 1.7, color: CINZA }}>
      {children}
    </p>
  );
}

function Botao({ href, children, claro = false }: { href: string; children: React.ReactNode; claro?: boolean }) {
  return (
    <Link
      href={href}
      className={claro ? "fx-btn-fantasma" : "fx-btn-amarelo"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        marginTop: 26,
        padding: "12px 24px",
        borderRadius: 999,
        fontSize: 15,
        fontWeight: 700,
        whiteSpace: "nowrap",
        // as classes fx-btn-* só cuidam do hover; a cor vem daqui, como nas outras seções
        ...(claro
          ? { border: "1px solid #d9dcd9", color: TINTA, background: "#fff" }
          : { background: AMARELO, color: TINTA }),
      }}
    >
      {children}
    </Link>
  );
}

/** Barra cinza no lugar de texto: o formato do perfil, sem inventar conteúdo. */
function Linha({ w, h = 7, cor = "#e6e8e6", mt = 6 }: { w: string; h?: number; cor?: string; mt?: number }) {
  return <span style={{ display: "block", width: w, height: h, borderRadius: 99, background: cor, marginTop: mt }} />;
}

function Estrelas({ tamanho = 11 }: { tamanho?: number }) {
  return (
    <span style={{ display: "inline-flex", gap: 2 }} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} width={tamanho} height={tamanho} viewBox="0 0 24 24" fill={AMARELO}>
          <path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" />
        </svg>
      ))}
    </span>
  );
}

/** Moldura de celular feita em CSS — leve, nítida em qualquer tela e sem PNG. */
function Celular({ children, legenda }: { children: React.ReactNode; legenda: string }) {
  return (
    <figure data-vitrine-tela="1" style={{ margin: 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div
        style={{
          width: "min(270px,72vw)",
          aspectRatio: "9 / 18.5",
          borderRadius: 38,
          padding: 9,
          background: "#14171b",
          boxShadow: "0 30px 60px -28px rgba(20,23,27,0.55), inset 0 0 0 1.5px #2c3036",
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: 30,
            overflow: "hidden",
            background: "#f4f5f4",
            containerType: "size",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: 8,
              left: "50%",
              transform: "translateX(-50%)",
              width: 74,
              height: 20,
              borderRadius: 99,
              background: "#14171b",
              zIndex: 2,
            }}
          />
          {children}
        </div>
      </div>
      <figcaption style={{ marginTop: 10, fontSize: 11.5, color: "#8b9198" }}>{legenda}</figcaption>
    </figure>
  );
}

const MOSAICO = ["#f3d27a", "#cfd8dc", "#e8b48a", "#b9cbb5", "#d7c4e4", "#f0c9a4"];

function TelaPerfil() {
  return (
    <div className="fx-rolar" style={{ padding: "40px 14px 18px" }} aria-hidden="true">
      {/* cabeçalho do perfil */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 46, height: 46, borderRadius: 14, background: "linear-gradient(135deg,#ffd760,#f3a712)" }} />
        <span style={{ flex: 1 }}>
          <Linha w="70%" h={9} cor="#2b3036" mt={0} />
          <Linha w="45%" />
        </span>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
        <span style={{ fontSize: 9.5, fontWeight: 700, color: "#1d7a46", background: "#dff3e7", borderRadius: 99, padding: "3px 8px" }}>
          Selo Fixly
        </span>
        <span style={{ fontSize: 9.5, fontWeight: 600, color: TINTA, background: "#fff", borderRadius: 99, padding: "3px 8px" }}>
          Eletricista
        </span>
      </div>

      {/* descrição */}
      <p style={{ margin: "16px 0 0", fontSize: 10, fontWeight: 700, color: TINTA }}>Sobre</p>
      <Linha w="100%" />
      <Linha w="92%" />
      <Linha w="64%" />

      {/* números */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginTop: 14 }}>
        {["Nota", "Serviços", "Seguidores"].map((t) => (
          <span key={t} style={{ background: "#fff", borderRadius: 10, padding: "8px 6px", textAlign: "center" }}>
            <Linha w="50%" h={8} cor="#2b3036" mt={0} />
            <span style={{ display: "block", fontSize: 8.5, color: "#8b9198", marginTop: 4 }}>{t}</span>
          </span>
        ))}
      </div>

      {/* trabalhos */}
      <p style={{ margin: "16px 0 6px", fontSize: 10, fontWeight: 700, color: TINTA }}>Trabalhos</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
        {MOSAICO.map((c, i) => (
          <span key={i} style={{ aspectRatio: "1", borderRadius: 8, background: c }} />
        ))}
      </div>

      {/* avaliações */}
      <p style={{ margin: "16px 0 0", fontSize: 10, fontWeight: 700, color: TINTA }}>Avaliações</p>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ background: "#fff", borderRadius: 10, padding: 9, marginTop: 7 }}>
          <Estrelas />
          <Linha w="95%" />
          <Linha w={i === 1 ? "58%" : "76%"} />
        </div>
      ))}
    </div>
  );
}

function TelaEmpreiteiros() {
  const LOGOS = ["#1f2329", "#2f6f4f", "#8a5a1c"];
  return (
    <div style={{ padding: "40px 12px 18px" }} aria-hidden="true">
      <p style={{ margin: "0 0 8px", fontSize: 12, fontWeight: 800, color: TINTA }}>Empreiteiros</p>
      <span style={{ display: "block", height: 26, borderRadius: 9, background: "#fff", border: "1px solid #e4e7e4" }} />
      {LOGOS.map((cor, i) => (
        <div key={i} style={{ background: "#fff", borderRadius: 12, padding: 9, marginTop: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ width: 30, height: 30, borderRadius: 9, background: cor, flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <Linha w="66%" h={8} cor="#2b3036" mt={0} />
              <Linha w="44%" h={6} />
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 3, marginTop: 7 }}>
            {MOSAICO.slice(i, i + 4).map((c, j) => (
              <span key={j} style={{ aspectRatio: "1", borderRadius: 5, background: c }} />
            ))}
          </div>
          <span
            style={{
              display: "block",
              marginTop: 7,
              height: 18,
              borderRadius: 7,
              background: "#22a35a",
              color: "#fff",
              fontSize: 8.5,
              fontWeight: 700,
              lineHeight: "18px",
              textAlign: "center",
            }}
          >
            WhatsApp
          </span>
        </div>
      ))}
    </div>
  );
}

function Cartao({ titulo, children, icone }: { titulo: string; children: React.ReactNode; icone: string }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e4e7e4", borderRadius: 22, padding: "clamp(20px,3vw,30px)" }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 44,
          height: 44,
          borderRadius: 14,
          background: "rgba(255,193,7,0.16)",
          color: AMBAR,
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icone} />
        </svg>
      </span>
      <h3 style={{ margin: "14px 0 0", fontSize: 19, fontWeight: 800, letterSpacing: "-0.015em", color: TINTA }}>{titulo}</h3>
      <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.65, color: CINZA }}>{children}</p>
    </div>
  );
}

export function Vitrine() {
  return (
    <section
      id="vitrine"
      style={{ background: "#fafafa", padding: "clamp(56px,8vw,100px) clamp(16px,4vw,32px)" }}
    >
      <div style={{ maxWidth: 1080, margin: "0 auto", display: "grid", gap: "clamp(64px,9vw,120px)" }}>
        {/* 1. Profiler: texto à esquerda, celular à direita */}
        <div data-vitrine-linha="1">
          <div>
            <Rotulo>Profiler</Rotulo>
            <Titulo>
              Tenha o seu próprio <Destaque>perfil</Destaque>
            </Titulo>
            <Texto>
              Cada profissional tem uma página com a descrição do trabalho, fotos e vídeos das obras,
              a região que atende e as avaliações de quem já contratou. Antes de pedir, você vê quem
              vai aparecer na sua casa.
            </Texto>
            <Botao href="/profissionais">Ver profissionais</Botao>
          </div>
          <Celular legenda="Ilustração do perfil no app">
            <TelaPerfil />
          </Celular>
        </div>

        {/* 2. Empreiteiros: celular à esquerda, texto à direita */}
        <div data-vitrine-linha="1" data-vitrine-invertida="1">
          <Celular legenda="Ilustração da lista de empreiteiros">
            <TelaEmpreiteiros />
          </Celular>
          <div>
            <Rotulo>Empreiteiros</Rotulo>
            <Titulo>
              Obra grande? Ache a <Destaque>empresa</Destaque> certa
            </Titulo>
            <Texto>
              Empresas de construção e reforma anunciam a equipe, as especialidades e as fotos das
              obras. Você compara pelo trabalho e fala direto com elas, pelo WhatsApp ou telefone.
            </Texto>
            <Botao href={`${APP_ORIGIN}/app/contratante/empreiteiros`} claro>
              Ver empreiteiros
            </Botao>
          </div>
        </div>

        {/* 3. Segurança: pagamento + selo */}
        <div>
          <div style={{ textAlign: "center" }}>
            <Rotulo>Segurança</Rotulo>
            <h2
              style={{
                margin: "10px auto 0",
                fontSize: "clamp(26px,3.2vw,38px)",
                lineHeight: 1.15,
                fontWeight: 800,
                letterSpacing: "-0.025em",
                color: TINTA,
                maxWidth: "20ch",
                textWrap: "balance",
              }}
            >
              O seu dinheiro <Destaque>protegido</Destaque> do começo ao fim
            </h2>
          </div>
          <div data-vitrine-cartoes="1">
            <Cartao
              titulo="Pagamento protegido"
              icone="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z M9 12l2 2 4-4"
            >
              Pague por Pix ou cartão de crédito. O valor fica retido na Fixly e só vai para o
              profissional quando você aprovar o serviço concluído.
            </Cartao>
            <Cartao
              titulo="Selo Fixly"
              icone="M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M8.2 13.9 7 23l5-3 5 3-1.2-9.1"
            >
              {/* mesma régua de `providerReputation` e da cláusula 9: nota MAIOR que 4,5 */}
              Profissional com {SELO_MIN_SERVICOS} serviços ou mais e nota acima de{" "}
              {String(SELO_MIN_NOTA).replace(".", ",")} ganha o selo. Ele aparece no perfil e cai sozinho
              se a qualidade baixar.
            </Cartao>
          </div>
          <div style={{ textAlign: "center" }}>
            <Botao href="/profissionais">Ver os profissionais, sem criar conta</Botao>
          </div>
        </div>
      </div>
    </section>
  );
}
