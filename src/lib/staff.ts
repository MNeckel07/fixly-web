import "server-only";

import { createAdminClient } from "@/lib/supabase/server";
import { sendEmailBestEffort, serviceNotificationEmailHtml } from "@/lib/email";
import { adminUrl } from "@/lib/appRole";
import { hasPerm, type PermKey } from "@/lib/permissions";

/**
 * AVISOS PARA A EQUIPE (Fixly 14, pág. 8) — *"colocar notificação, tanto no
 * site, o numerozinho, quanto pelo email, das denúncias e suportes"*.
 *
 * Módulo de servidor, e NÃO um arquivo "use server": tudo que sai de um
 * arquivo de actions vira endpoint que qualquer um aciona por POST. Uma
 * função genérica "manda e-mail para a equipe" ali seria um canal aberto para
 * spam com a marca do Fixly. Aqui ela só é chamada por código do servidor que
 * já conferiu o que aconteceu (denúncia gravada, chamado aberto, saque pedido).
 */

/** Quem da equipe cuida disto: admin ativo com a permissão (lista vazia = tudo). */
async function destinatarios(perm: PermKey): Promise<{ email: string; name: string }[]> {
  const admin = createAdminClient();
  const { data: staff } = await admin
    .from("profiles")
    .select("id, full_name, permissions, active")
    .eq("role", "admin");
  const ids = (staff ?? [])
    .filter((s: any) => s.active !== false && hasPerm(s.permissions, perm))
    .map((s: any) => s.id as string);
  if (ids.length === 0) return [];
  const { data: priv } = await admin.from("profiles_private").select("id, email").in("id", ids);
  const nome = new Map((staff ?? []).map((s: any) => [s.id, s.full_name as string]));
  return (priv ?? [])
    .filter((p: any) => p.email && !String(p.email).endsWith(".invalid"))
    .map((p: any) => ({ email: p.email as string, name: nome.get(p.id) ?? "equipe" }));
}

/**
 * E-mail para a equipe responsável. O link aponta para o PAINEL (`adminUrl`),
 * não para o site — o painel mora em outro domínio (armadilha 20 do doc 03).
 */
export async function avisarEquipe(opts: {
  perm: PermKey;
  subject: string;
  title: string;
  lead: string;
  path: string;
  cta: string;
}) {
  try {
    const lista = await destinatarios(opts.perm);
    await Promise.allSettled(
      lista.map((d) =>
        sendEmailBestEffort({
          to: d.email,
          subject: opts.subject,
          html: serviceNotificationEmailHtml({
            name: d.name,
            title: opts.title,
            lead: opts.lead,
            cta: opts.cta,
            url: `${adminUrl()}${opts.path}`,
          }),
        }),
      ),
    );
  } catch (e) {
    // aviso é enfeite: a denúncia/o chamado/o saque já foram gravados
    console.error("[equipe] aviso não enviado:", e);
  }
}

/**
 * Contadores do menu do painel. Lidos com a chave de servidor no layout (que
 * já exigiu `requireRole("admin")`).
 *
 *  • Suporte    — chamados `aberto` (ninguém pegou) + chamados com mensagem do
 *                 cliente ainda não lida pela equipe
 *  • Denúncias  — denúncias `aberta`
 *  • Saques     — pedidos `solicitado` (o Pix é feito à mão no painel)
 */
export async function contadoresDoPainel(): Promise<Record<string, number>> {
  const admin = createAdminClient();
  try {
    const [{ count: denuncias }, { count: saques }, { data: tickets }] = await Promise.all([
      admin.from("reports").select("id", { count: "exact", head: true }).eq("status", "aberta"),
      admin.from("withdrawals").select("id", { count: "exact", head: true }).eq("status", "solicitado"),
      admin.from("tickets").select("id, opener_id, status, conversation_id").neq("status", "resolvido"),
    ]);

    const pendentes = new Set<string>();
    const abertos = (tickets ?? []) as { id: string; opener_id: string; status: string; conversation_id: string | null }[];
    for (const t of abertos) if (t.status === "aberto") pendentes.add(t.id);

    const comConversa = abertos.filter((t) => t.conversation_id);
    if (comConversa.length > 0) {
      const { data: naoLidas } = await admin
        .from("messages")
        .select("conversation_id, sender_id")
        .in("conversation_id", comConversa.map((t) => t.conversation_id!))
        .is("read_at", null);
      for (const m of (naoLidas ?? []) as { conversation_id: string; sender_id: string }[]) {
        const t = comConversa.find((x) => x.conversation_id === m.conversation_id);
        if (t && m.sender_id === t.opener_id) pendentes.add(t.id);
      }
    }

    return {
      "/admin/suporte": pendentes.size,
      "/admin/denuncias": denuncias ?? 0,
      "/admin/saques": saques ?? 0,
    };
  } catch (e) {
    // contador é enfeite: o painel abre mesmo sem ele
    console.error("[painel] contadores:", e);
    return {};
  }
}
