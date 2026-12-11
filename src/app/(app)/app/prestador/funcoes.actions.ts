"use server";

import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";

/**
 * Funções (serviços) do prestador depois do cadastro — Fixly 16, item 4:
 * "se cadastrou só como pintor, mas começou a fazer frete".
 *
 * `provider_categories` é o que manda na vitrine e no `dispatch_request`
 * (0010+): gravar aqui já faz o perfil público mostrar a função e os pedidos
 * dessa categoria chegarem. `profiles.category_id` é só a principal (cartão e
 * cabeçalho do perfil); se ela sair da lista, a primeira que sobrou assume —
 * senão o dispatch, que também olha `category_id`, continuaria mandando
 * pedidos de uma função que ele tirou.
 *
 * Escrita com a chave de serviço DEPOIS de conferir que quem chama é prestador:
 * o `profiles` tem guarda de coluna e a troca precisa ser uma coisa só.
 */
export async function salvarMinhasFuncoes(ids: string[]): Promise<{ ok: true } | { erro: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessão expirada. Entre de novo." };

  const unicos = [...new Set((ids ?? []).filter((x) => typeof x === "string"))].slice(0, 40);
  if (unicos.length === 0) return { erro: "Deixe pelo menos um serviço marcado." };

  const admin = createAdminClient();
  const { data: perfil } = await admin
    .from("profiles")
    .select("role, category_id, card_category_id")
    .eq("id", user.id)
    .maybeSingle();
  if (perfil?.role !== "prestador") return { erro: "Só profissionais têm serviços no perfil." };

  const { data: validas } = await admin.from("service_categories").select("id").in("id", unicos);
  const ok = new Set((validas ?? []).map((c: { id: string }) => c.id));
  const lista = unicos.filter((id) => ok.has(id));
  if (lista.length === 0) return { erro: "Serviço inválido." };

  const { error: eDel } = await admin
    .from("provider_categories")
    .delete()
    .eq("provider_id", user.id)
    .not("category_id", "in", `(${lista.join(",")})`);
  if (eDel) return { erro: "Não foi possível salvar. Tente de novo." };
  const { error: eIns } = await admin
    .from("provider_categories")
    .upsert(lista.map((category_id) => ({ provider_id: user.id, category_id })), {
      onConflict: "provider_id,category_id",
      ignoreDuplicates: true,
    });
  if (eIns) return { erro: "Não foi possível salvar. Tente de novo." };

  const patch: Record<string, string | null> = {};
  if (!perfil.category_id || !lista.includes(perfil.category_id)) patch.category_id = lista[0];
  if (perfil.card_category_id && !lista.includes(perfil.card_category_id)) patch.card_category_id = null;
  if (Object.keys(patch).length) {
    const { error } = await admin.from("profiles").update(patch).eq("id", user.id);
    if (error) return { erro: "Serviços salvos, mas a função principal não foi atualizada." };
  }

  revalidatePath("/app/prestador", "layout");
  revalidatePath("/p/[handle]", "page");
  return { ok: true };
}
