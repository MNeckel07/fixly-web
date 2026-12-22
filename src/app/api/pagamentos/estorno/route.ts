import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { decidirValorRetido } from "@/lib/estornoServidor";

export const dynamic = "force-dynamic";

/**
 * Estorno pedido pelo PAINEL (fixly.fun) e executado aqui, onde estão as
 * credenciais do gateway. A autorização é a sessão do admin no cabeçalho —
 * cookie não vale, então nenhuma outra página consegue acionar isto.
 */
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return NextResponse.json({ ok: false, error: "Não autenticado" }, { status: 401 });

  const admin = createAdminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return NextResponse.json({ ok: false, error: "Não autenticado" }, { status: 401 });

  const b = await req.json().catch(() => null);
  const uuid = /^[0-9a-f-]{36}$/i;
  if (
    !b || typeof b.valor !== "number" || !uuid.test(String(b.requestId)) ||
    (b.reportId != null && !uuid.test(String(b.reportId))) ||
    (b.motivo != null && typeof b.motivo !== "string")
  ) {
    return NextResponse.json({ ok: false, error: "Pedido inválido" }, { status: 400 });
  }

  try {
    const r = await decidirValorRetido(admin, data.user.id, {
      requestId: b.requestId,
      valor: b.valor,
      motivo: b.motivo?.slice(0, 2000),
      reportId: b.reportId ?? undefined,
    });
    return NextResponse.json(r);
  } catch (e) {
    console.error("[estorno]", e);
    return NextResponse.json({ ok: false, error: "Falha ao estornar. Aguarde 2 minutos e repita com o mesmo valor." }, { status: 500 });
  }
}
