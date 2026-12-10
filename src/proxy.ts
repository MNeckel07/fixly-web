import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { appRole, pathAllowed } from "@/lib/appRole";
import { COOKIE_MODO_APP, MODO_APP_MAX_AGE } from "@/lib/modoApp";

// Next.js 16: o antigo "middleware" agora se chama "proxy" (runtime nodejs).
export async function proxy(request: NextRequest) {
  const role = appRole(request.headers.get("host"));
  const { pathname } = request.nextUrl;

  // No painel, a raiz não é o site: manda direto para /admin.
  if (role === "admin" && pathname === "/") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  /**
   * Barreira entre os ambientes. Responde **404**, não 403: um 403 confirmaria
   * que a rota existe do outro lado. Para quem estiver varrendo o fixly.company
   * atrás de `/admin`, o painel simplesmente não existe.
   */
  if (!pathAllowed(role, pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  // MODO APP (ver lib/modoApp.ts). Dentro do app, a raiz não é a vitrine do
  // site: o logo/atalho que leve a "/" volta para a entrada do app.
  const pediuApp = role === "site" && request.nextUrl.searchParams.get("origem") === "app";
  const emApp = role === "site" && (pediuApp || request.cookies.get(COOKIE_MODO_APP)?.value === "1");
  if (emApp && pathname === "/") {
    return NextResponse.redirect(new URL("/app", request.url));
  }

  const response = await updateSession(request);
  if (pediuApp) {
    response.cookies.set(COOKIE_MODO_APP, "1", {
      path: "/",
      maxAge: MODO_APP_MAX_AGE,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
  }
  return response;
}

export const config = {
  matcher: [
    // Tudo, exceto assets estáticos e imagens
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
