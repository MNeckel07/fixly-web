import "server-only";
import type { createAdminClient } from "@/lib/supabase/server";
import { sendEmailBestEffort, serviceNotificationEmailHtml } from "@/lib/email";
import { linkDoPedido, notificar } from "@/lib/notificacoes";
import { AUTO_RELEASE_DAYS } from "@/lib/pricing";
import { siteUrl } from "@/lib/appRole";
import { diaBR, FUSO_BR } from "@/lib/fuso";

/**
 * "O PROFISSIONAL CONCLUIU — CONFIRA ATÉ dd/mm" (Pontos em Aberto, item 6).
 *
 * Os Termos fazem deste aviso a CONDIÇÃO da aprovação tácita: sem ele, o
 * silêncio do cliente não aprova nada. Por isso o prazo dos 7 dias conta do
 * AVISO (hora do servidor), e não de `provider_done_at` (hora do aparelho do
 * profissional). Quem usa:
 *   • `notifyDone` — na hora em que o profissional toca em "Concluir serviço";
 *   • o cron do escrow — se a chamada acima se perdeu (aba fechada, sem rede),
 *     avisa na manhã seguinte e o prazo começa ali.
 *
 * ⚠️ `server-only`, não "use server": quem chama já conferiu a permissão.
 */

const DIA_MS = 86_400_000;
/** Etapas em que o serviço pode estar quando o profissional diz que terminou. */
export const ETAPAS_ABERTAS = ["aceito", "a_caminho", "em_andamento"];

export const prazoDeAprovacao = (avisadoEm: Date) => new Date(avisadoEm.getTime() + AUTO_RELEASE_DAYS * DIA_MS);

/**
 * O aviso diz "até 28/12": o dia 28 vale INTEIRO. A rotina roda às 9h, então
 * comparar só as 168 horas liberaria o dinheiro ainda na manhã do último dia.
 */
export const prazoEncerrado = (avisadoEm: Date, agora: Date) => diaBR(agora) > diaBR(prazoDeAprovacao(avisadoEm));

export const diaMes = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_BR, day: "2-digit", month: "2-digit" }).format(d);

const escapar = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Avisa o cliente (sininho + e-mail) UMA vez por conclusão e devolve quando ele
 * foi avisado. `null` = não deu para avisar; o prazo não começa.
 *
 * O registro leva o instante da conclusão no `kind`: se o pedido voltar para a
 * fila e outro profissional concluir, é outra conclusão, com outro prazo.
 */
export async function avisarConclusao(
  admin: ReturnType<typeof createAdminClient>,
  requestId: string,
): Promise<Date | null> {
  const { data: req, error } = await admin
    .from("service_requests")
    .select("id, client_id, provider_id, status, no_charge, provider_done_at, category:service_categories(name)")
    .eq("id", requestId)
    .maybeSingle();
  if (error) throw new Error(`pedido: ${error.message}`);
  if (!req?.provider_done_at || !ETAPAS_ABERTAS.includes(req.status)) return null;

  const kind = `concluiu_${new Date(req.provider_done_at).getTime()}`;
  const { data: antes, error: logErr } = await admin
    .from("notification_log")
    .select("created_at")
    .eq("profile_id", req.client_id)
    .eq("kind", kind)
    .eq("ref_id", req.id)
    .order("created_at")
    .limit(1);
  if (logErr) throw new Error(`registro do aviso: ${logErr.message}`);
  if (antes?.[0]) return new Date(antes[0].created_at);

  const [{ data: cliente }, { data: priv }, { data: prestador }] = await Promise.all([
    admin.from("profiles").select("full_name").eq("id", req.client_id).maybeSingle(),
    admin.from("profiles_private").select("email").eq("id", req.client_id).maybeSingle(),
    admin.from("profiles").select("full_name").eq("id", req.provider_id).maybeSingle(),
  ]);
  const agora = new Date();
  const prazo = diaMes(prazoDeAprovacao(agora));
  const categoria = (Array.isArray(req.category) ? req.category[0] : req.category)?.name ?? "serviço";
  const profissional = (prestador?.full_name as string | undefined) ?? "O profissional";
  const desfecho = req.no_charge ? "o serviço é aprovado" : "o serviço é aprovado e o pagamento é liberado";
  const link = linkDoPedido("cliente", req.id);

  const noApp = await notificar(admin, req.client_id, {
    tipo: "concluido",
    titulo: "Serviço concluído: confira e aprove",
    corpo: `${profissional.split(" ")[0]} concluiu o serviço de ${categoria}. Aprove ou relate um problema até ${prazo}. Sem resposta, ${desfecho}.`,
    link,
  });
  const email = priv?.email
    ? await sendEmailBestEffort({
        to: priv.email as string,
        subject: `Serviço concluído: confira até ${prazo} — Fixly`,
        html: serviceNotificationEmailHtml({
          name: (cliente?.full_name as string | undefined) ?? "Cliente",
          title: "O profissional concluiu o serviço",
          lead:
            `<b>${escapar(profissional)}</b> marcou como concluído o seu serviço de <b>${escapar(categoria)}</b>. ` +
            `Confira se ficou tudo certo e aprove. Se algo não saiu como combinado, fale com o profissional pelo chat ou ` +
            `registre uma denúncia na tela do serviço. Você tem <b>${AUTO_RELEASE_DAYS} dias</b>: sem resposta até o prazo, ${desfecho} automaticamente.`,
          highlight: `Responda até ${prazo}`,
          cta: "Conferir o serviço",
          url: `${siteUrl()}${link}`,
        }),
      })
    : { sent: false };
  if (!noApp && !email.sent) return null;

  const { error: insErr } = await admin
    .from("notification_log")
    .insert({ profile_id: req.client_id, kind, ref_id: req.id });
  if (insErr) {
    console.error("[conclusao] aviso enviado mas não registrado:", insErr.message);
    return null;
  }
  return agora;
}
