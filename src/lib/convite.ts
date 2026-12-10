import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * CONVITE DO APP (uso antecipado, 10/12/2026)
 * ===========================================
 *
 * O app instalável está em validação com um grupo pequeno. A página de
 * instalação mora no `fixly.fun/instalar` (domínio que ninguém de fora
 * conhece, fora do Google) e só abre com um código de convite.
 *
 * Fluxo:
 *   fixly.fun/instalar?convite=CODIGO  → código conferido aqui
 *   → fixly.company/instalar?c=TOKEN   → onde o iPhone "Adiciona à Tela de
 *     Início" (o app precisa nascer no domínio do sistema: é lá que ficam a
 *     sessão e o Apple Pay registrado no Stripe).
 *
 * O TOKEN é assinado (HMAC) e vence: o link do segundo passo não vira um
 * convite eterno se alguém o repassar.
 *
 * Variáveis (Render, nos DOIS serviços para o segredo; códigos só no painel):
 *   CONVITES_APP     códigos aceitos, separados por vírgula (ex.: "VALIDA-2026,EQUIPE")
 *   CONVITE_SEGREDO  chave do HMAC; na falta, deriva da SUPABASE_SECRET_KEY,
 *                    que já existe igual nos dois serviços.
 *
 * ⚠️ O limite é de DIVULGAÇÃO, não de acesso: o sistema em si continua sendo
 * o fixly.company de sempre. O convite controla quem recebe o app.
 */

const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;

function codigos(): string[] {
  return (process.env.CONVITES_APP ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => c.length >= 4);
}

export function convitesAbertos(): boolean {
  return codigos().length > 0;
}

function igual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function conviteValido(codigo: string | null | undefined): boolean {
  const c = (codigo ?? "").trim().toUpperCase();
  if (!c) return false;
  return codigos().some((ok) => igual(ok, c));
}

function chave(): string | null {
  const propria = process.env.CONVITE_SEGREDO?.trim();
  if (propria) return propria;
  const base = process.env.SUPABASE_SECRET_KEY?.trim();
  return base ? createHash("sha256").update(`fixly-convite:${base}`).digest("hex") : null;
}

function assinar(dado: string, k: string): string {
  return createHmac("sha256", k).update(dado).digest("base64url");
}

/** Token de curta duração para o segundo passo (no fixly.company). */
export function tokenDeInstalacao(): string | null {
  const k = chave();
  if (!k) return null;
  const vence = String(Date.now() + VALIDADE_MS);
  return `${vence}.${assinar(vence, k)}`;
}

export function tokenValido(token: string | null | undefined): boolean {
  const k = chave();
  if (!k || !token) return false;
  const [vence, assinatura] = token.split(".");
  if (!vence || !assinatura || !/^\d+$/.test(vence)) return false;
  if (Number(vence) < Date.now()) return false;
  return igual(assinatura, assinar(vence, k));
}
