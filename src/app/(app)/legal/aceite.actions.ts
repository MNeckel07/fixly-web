"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { DOCUMENTOS, LEGAL_VERSION, type SlugLegal } from "@/lib/legal";
import { DOCS_V2 } from "@/content/legal/v2";

/**
 * ACEITE DOS DOCUMENTOS JURÍDICOS (Termos de Uso, item 1)
 *
 * "O aceite é registrado eletronicamente pela FIXly, com armazenamento de data,
 * hora, endereço IP, identificação do dispositivo e versão dos Termos." Antes
 * o app gravava só data e versão, e do lado do NAVEGADOR (o cliente escolhia a
 * data). Agora é o servidor que carimba tudo:
 *  • linha em `aceites_legais` (0047, só-de-inserção);
 *  • `profiles.terms_version/terms_accepted_at` (o que o app consulta);
 *  • cópia em texto do que foi aceito, com os metadados, na pasta de
 *    documentos do usuário — a "via" que ele recebeu.
 *
 * Se a 0047 ainda não estiver no banco, a linha falha, o erro vai para o log e
 * o resto segue: travar o cadastro (ou prender quem já tem conta na tela de
 * re-aceite) por causa da tabela de prova seria pior que a falta dela.
 */
export async function registrarAceite(
  contexto: "cadastro" | "atualizacao" | "contratacao",
  referencia?: string | null,
): Promise<{ ok: true } | { erro: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessão expirada. Entre de novo." };

  const h = await headers();
  const cadeia = h.get("x-forwarded-for");
  const ip =
    h.get("cf-connecting-ip") ||
    (cadeia ? cadeia.split(",").map((s) => s.trim()).filter(Boolean).pop() : null) ||
    h.get("x-real-ip") ||
    null;
  const ua = (h.get("user-agent") ?? "").slice(0, 400) || null;
  const agora = new Date();
  const ref = referencia && /^[0-9a-f-]{36}$/i.test(referencia) ? referencia : null;

  const admin = createAdminClient();
  const { error: eLog } = await admin.from("aceites_legais").insert({
    profile_id: user.id,
    versao: LEGAL_VERSION,
    contexto,
    referencia: ref,
    aceito_em: agora.toISOString(),
    ip,
    ip_cadeia: cadeia?.slice(0, 300) ?? null,
    user_agent: ua,
  });
  if (eLog) console.error("[aceite] registro falhou (a 0047 está aplicada?):", eLog.message);

  if (contexto === "contratacao") return { ok: true };

  const { error: eProf } = await admin
    .from("profiles")
    .update({ terms_version: LEGAL_VERSION, terms_accepted_at: agora.toISOString() })
    .eq("id", user.id);
  if (eProf) {
    console.error("[aceite] profiles:", eProf.message);
    return { erro: "Não foi possível registrar o aceite. Tente de novo." };
  }

  // a "via" do usuário: o texto integral aceito + os metadados do aceite
  const via =
    `FIXLY — ACEITE DOS DOCUMENTOS JURÍDICOS — versão ${LEGAL_VERSION}\n` +
    `Usuário: ${user.id}\nContexto: ${contexto}\nData e hora (UTC): ${agora.toISOString()}\n` +
    `IP: ${ip ?? "—"}\nDispositivo: ${ua ?? "—"}\n\n` +
    DOCUMENTOS.map((d) => `==== ${d.titulo.toUpperCase()} ====\n\n${DOCS_V2[d.slug].replace(/\*\*/g, "")}`).join("\n\n");
  const caminho = `${user.id}/termos_aceite-v${LEGAL_VERSION}-${agora.getTime()}.txt`;
  const { error: eUp } = await admin.storage
    .from("documentos")
    .upload(caminho, new Blob([via], { type: "text/plain;charset=utf-8" }), { upsert: false });
  if (eUp) console.error("[aceite] via em texto:", eUp.message);
  else await admin.from("documents").insert({ profile_id: user.id, kind: "termos_aceite", file_path: caminho });

  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Texto de um documento para o leitor do cadastro (sem login). */
export async function lerDocumentoLegal(slug: SlugLegal): Promise<string | null> {
  return DOCS_V2[slug] ?? null;
}
