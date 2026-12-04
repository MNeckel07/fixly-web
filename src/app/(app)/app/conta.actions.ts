"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";

/**
 * APAGAR A PRÓPRIA CONTA (Fixly 14, pág. 8).
 *
 * Não é um `delete` em `auth.users`: o perfil é referenciado por pedidos,
 * pagamentos, avaliações e saques, e apagar em cascata faria sumir o
 * histórico financeiro da OUTRA ponta (o cliente perderia o recibo do
 * serviço; o profissional, a avaliação que recebeu). O que se faz é:
 *
 *   1. recusar enquanto houver coisa em aberto — serviço em andamento ou
 *      dinheiro do profissional ainda na plataforma. Fechar a conta no meio de
 *      um serviço pago deixaria a outra ponta sem ninguém do outro lado;
 *   2. ANONIMIZAR: nome vira "Conta excluída", some foto, bio, @, portfólio,
 *      anúncio de empresa, seguidores e todos os contatos (e-mail, telefone,
 *      endereço, dados bancários, chave Pix);
 *   3. tirar o perfil de qualquer vitrine (`status = reprovado` — a RLS só
 *      mostra prestador `aprovado`) e marcar `deleted_at`;
 *   4. bloquear o login e liberar o e-mail para um cadastro novo.
 *
 * Fica guardado só o que a lei exige para operação financeira: o CPF e o
 * histórico de pedidos/pagamentos (que também é da outra ponta).
 *
 * Tudo com a chave de servidor, depois de conferir a sessão: o
 * `guard_profile_changes` não deixa o próprio usuário mexer em
 * `status`/`active`, e é assim que tem de ser.
 */
export async function deleteMyAccount(confirmacao: string): Promise<{ ok: boolean; error?: string }> {
  if (confirmacao.trim().toUpperCase() !== "EXCLUIR") {
    return { ok: false, error: 'Digite EXCLUIR para confirmar.' };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Não autenticado" };

  const admin = createAdminClient();
  const { data: prof } = await admin.from("profiles").select("id, role").eq("id", user.id).maybeSingle();
  if (!prof) return { ok: false, error: "Perfil não encontrado." };
  if (prof.role === "admin") {
    return { ok: false, error: "Contas da equipe são removidas pelo painel, em Usuários." };
  }

  // 1a. serviço em aberto, de qualquer lado
  const { count: comoCliente } = await admin
    .from("service_requests")
    .select("id", { count: "exact", head: true })
    .eq("client_id", user.id)
    .in("status", ["aceito", "a_caminho", "em_andamento"]);
  const { count: comoPrestador } = await admin
    .from("service_requests")
    .select("id", { count: "exact", head: true })
    .eq("provider_id", user.id)
    .in("status", ["aceito", "a_caminho", "em_andamento"]);
  if ((comoCliente ?? 0) + (comoPrestador ?? 0) > 0) {
    return {
      ok: false,
      error: "Você tem serviço em andamento. Conclua ou cancele antes de excluir a conta.",
    };
  }

  // 1b. dinheiro do profissional ainda aqui dentro
  if (prof.role === "prestador") {
    const { data: saldo } = await supabase.rpc("provider_balance");
    const s: any = Array.isArray(saldo) ? saldo[0] : saldo;
    const aReceber =
      Number(s?.disponivel ?? 0) + Number(s?.a_liberar ?? 0) + Number(s?.em_servico ?? 0);
    if (aReceber > 0) {
      return {
        ok: false,
        error: "Ainda há valores seus no Fixly. Faça o saque em Ganhos antes de excluir a conta.",
      };
    }
    const { count: saquesAbertos } = await admin
      .from("withdrawals")
      .select("id", { count: "exact", head: true })
      .eq("provider_id", user.id)
      .not("status", "in", "(pago,recusado)");
    if ((saquesAbertos ?? 0) > 0) {
      return { ok: false, error: "Há um saque em processamento. Aguarde o pagamento para excluir a conta." };
    }
  }

  // pedidos ainda procurando profissional morrem junto (ninguém vai pagar por eles)
  await admin
    .from("service_requests")
    .update({ status: "cancelado", cancel_reason: "Conta do cliente excluída" })
    .eq("client_id", user.id)
    .in("status", ["buscando", "proposta_enviada"]);

  // 2. arquivos públicos (portfólio, foto, logo da empresa)
  const { data: itens } = await admin.from("portfolio_items").select("image_path").eq("provider_id", user.id);
  const fotos = (itens ?? []).map((i: any) => i.image_path).filter(Boolean);
  if (fotos.length) await admin.storage.from("portfolio").remove(fotos);
  await admin.from("portfolio_items").delete().eq("provider_id", user.id);

  const { data: empresas } = await admin.from("empreiteiros").select("id, logo_path").eq("owner_id", user.id);
  for (const e of empresas ?? []) {
    const { data: eitens } = await admin.from("empreiteiro_items").select("image_path").eq("empreiteiro_id", e.id);
    const efotos = (eitens ?? []).map((i: any) => i.image_path).filter(Boolean);
    if (efotos.length) await admin.storage.from("portfolio").remove(efotos);
    if (e.logo_path) await admin.storage.from("avatars").remove([e.logo_path]);
    await admin.from("empreiteiro_items").delete().eq("empreiteiro_id", e.id);
  }
  await admin.from("empreiteiros").delete().eq("owner_id", user.id);

  const { data: avatar } = await admin.from("profiles").select("avatar_path").eq("id", user.id).maybeSingle();
  if (avatar?.avatar_path) await admin.storage.from("avatars").remove([avatar.avatar_path]);

  await admin.from("follows").delete().or(`follower_id.eq.${user.id},following_id.eq.${user.id}`);
  await admin.from("provider_categories").delete().eq("provider_id", user.id);

  // 3. perfil anônimo e fora de toda vitrine
  const agora = new Date().toISOString();
  const { error: perfilErr } = await admin
    .from("profiles")
    .update({
      full_name: "Conta excluída",
      bio: null,
      headline: null,
      card_headline: null,
      specialties: null,
      handle: null,
      avatar_path: null,
      avatar_url: null,
      city: null,
      lat: null,
      lng: null,
      active: false,
      status: "reprovado",
      reject_reason: "Conta excluída pelo próprio usuário",
      deleted_at: agora,
    })
    .eq("id", user.id);
  if (perfilErr) {
    console.error("[excluir conta] perfil:", perfilErr.message);
    return { ok: false, error: "Não foi possível excluir a conta agora. Tente de novo ou fale com o suporte." };
  }

  const emailLivre = `excluida+${user.id}@contas.fixly.invalid`;
  await admin
    .from("profiles_private")
    .update({
      email: emailLivre,
      phone: null,
      rg: null,
      birth_date: null,
      gender: null,
      address: null,
      address_number: null,
      complement: null,
      neighborhood: null,
      zip_code: null,
      bank_name: null,
      bank_agency: null,
      bank_account: null,
      bank_account_type: null,
      pix_key: null,
      username: null,
    })
    .eq("id", user.id);

  // 4. login bloqueado e e-mail liberado para um cadastro novo
  const { error: authErr } = await admin.auth.admin.updateUserById(user.id, {
    email: emailLivre,
    email_confirm: true,
    ban_duration: "876000h",
    user_metadata: {},
  });
  if (authErr) console.error("[excluir conta] auth:", authErr.message);

  await supabase.auth.signOut();
  return { ok: true };
}
