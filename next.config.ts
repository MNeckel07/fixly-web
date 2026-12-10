import type { NextConfig } from "next";

// CSP: permite apenas as origens que o app realmente usa
// (Supabase, tiles do OpenStreetMap, geocode Nominatim, ViaCEP, Mercado Pago
// e Stripe — este último SÓ para Apple Pay/Google Pay, ver `lib/stripe.ts`).
//
// ⚠️ Sem as linhas do Stripe aqui, o botão das carteiras some SEM ERRO NENHUM:
// o navegador barra o `js.stripe.com`, o `carregarSdk()` devolve `false` e o
// componente esconde o botão de propósito. Ficaria parecendo credencial errada.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://sdk.mercadopago.com https://js.stripe.com https://*.js.stripe.com https://applepay.cdn-apple.com https://pay.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.supabase.co https://*.stripe.com",
  // VÍDEO do portfólio/empresa vem do Storage do Supabase. Sem esta linha o
  // `<video>` cai no `default-src 'self'` e o navegador o barra CALADO: o
  // player aparece preto, em 0:00, e parece arquivo corrompido (Fixly 15, pág. 1).
  "media-src 'self' blob: https://*.supabase.co",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://viacep.com.br https://nominatim.openstreetmap.org https://api.mercadopago.com https://sdk.mercadopago.com https://api.stripe.com https://r.stripe.com https://merchant-ui-api.stripe.com https://applepay.cdn-apple.com https://pay.google.com https://google.com/pay",
  // O botão das carteiras é um iframe do próprio Stripe (o cartão nunca passa
  // pelo nosso formulário) — e o `hooks.stripe.com` é o 3-D Secure.
  "frame-src https://*.mercadopago.com https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://pay.google.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // `payment` precisa ser DELEGADO ao iframe do Stripe: a Payment Request API
  // (Apple Pay/Google Pay) roda lá dentro, e `payment=(self)` sozinho a bloqueia.
  {
    key: "Permissions-Policy",
    value: 'geolocation=(self), camera=(), microphone=(), payment=(self "https://js.stripe.com" "https://*.js.stripe.com")',
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  /**
   * APPLE PAY — o caminho que a Apple visita.
   *
   * A verificação de domínio do Apple Pay na web exige o arquivo servido
   * exatamente em `/.well-known/apple-developer-merchantid-domain-association`,
   * sem redirecionamento (302 não serve — tem que ser 200 com o conteúdo).
   *
   * ⚠️ O App Router IGNORA pastas que começam com ponto: uma
   * `src/app/.well-known/…/route.ts` compila sem erro e não vira rota nenhuma
   * (some da lista de rotas do build). Por isso o handler mora em
   * `/apple-pay-dominio` e o caminho real é criado aqui — `rewrite`, não
   * `redirect`, justamente porque a Apple não segue redirecionamento.
   */
  async rewrites() {
    return [
      {
        source: "/.well-known/apple-developer-merchantid-domain-association",
        destination: "/apple-pay-dominio",
      },
    ];
  },
};

export default nextConfig;
