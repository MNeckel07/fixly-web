import "server-only";
import type { createAdminClient } from "@/lib/supabase/server";
import { sendEmailBestEffort, serviceNotificationEmailHtml } from "@/lib/email";
import { notificar, linkDoPedido } from "@/lib/notificacoes";
import { prazoDoReembolso } from "@/lib/cancellation";
import { brl } from "@/lib/pricing";

/**
 * AVISO DE CANCELAMENTO — Fixly 15, pág. 7: "tem que colocar uma notificação
 * pra quando um ou outro cancelar o serviço, algo bem explícito: Seu serviço
 * foi cancelado — bem aparente no e-mail e no app".
 *
 * Chamado DE DENTRO das server actions de cancelamento (`cancelService`,
 * `cancelJobAsProvider`), depois que o banco já gravou. Não é server action:
 * se fosse, qualquer um dispararia e-mail de "cancelado" para pedido alheio.
 */
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://fixly.company";

type Admin = ReturnType<typeof createAdminClient>;

async function contato(admin: Admin, id: string) {
  const [{ data: prof }, { data: priv }] = await Promise.all([
    admin.from("profiles").select("full_name").eq("id", id).maybeSingle(),
    admin.from("profiles_private").select("email").eq("id", id).maybeSingle(),
  ]);
  return { nome: (prof?.full_name as string | undefined) ?? "", email: (priv?.email as string | undefined) ?? null };
}

async function avisar(
  admin: Admin,
  destinoId: string,
  o: { titulo: string; texto: string; cta: string; alerta?: string; link: string },
) {
  await notificar(admin, destinoId, {
    tipo: o.alerta ? "cancelamento" : "estorno",
    titulo: o.titulo,
    corpo: o.texto,
    link: o.link,
    urgente: !!o.alerta,
  });
  const c = await contato(admin, destinoId);
  if (!c.email) return;
  await sendEmailBestEffort({
    to: c.email,
    subject: `${o.alerta ?? o.titulo} — Fixly`,
    html: serviceNotificationEmailHtml({
      name: c.nome || "você",
      title: o.titulo,
      lead: o.texto,
      cta: o.cta,
      url: `${APP_URL}${o.link}`,
      alerta: o.alerta,
    }),
  });
}

async function categoria(admin: Admin, requestId: string) {
  const { data } = await admin
    .from("service_requests")
    .select("category:service_categories(name)")
    .eq("id", requestId)
    .maybeSingle();
  const c = data ? (Array.isArray(data.category) ? data.category[0] : data.category) : null;
  return (c as { name?: string } | null)?.name ?? "serviço";
}

/** O CLIENTE cancelou: avisa o profissional do serviço — ou, sem profissional, quem mandou proposta. */
export async function avisarCancelamentoPeloCliente(
  admin: Admin,
  r: { id: string; provider_id: string | null; clienteNome: string },
) {
  const cat = await categoria(admin, r.id);
  let destinos: string[] = [];
  if (r.provider_id) destinos = [r.provider_id];
  else {
    const { data } = await admin.from("proposals").select("provider_id").eq("request_id", r.id);
    destinos = [...new Set(((data ?? []) as { provider_id: string }[]).map((p) => p.provider_id))];
  }
  const primeiro = r.clienteNome.split(" ")[0] || "O cliente";
  await Promise.all(
    destinos.map((d) =>
      avisar(admin, d, {
        alerta: "Serviço cancelado",
        titulo: r.provider_id ? `${primeiro} cancelou o serviço` : `${primeiro} cancelou o pedido`,
        texto: r.provider_id
          ? `O serviço de ${cat} foi cancelado pelo cliente. Se havia data marcada, ela saiu do seu calendário. Valores retidos seguem a política de cancelamento e aparecem em Ganhos.`
          : `O pedido de ${cat} em que você mandou proposta foi cancelado pelo cliente.`,
        cta: "Ver meus trabalhos",
        link: "/app/prestador/trabalho",
      }),
    ),
  );
}

/** O PROFISSIONAL cancelou ou desistiu: avisa o cliente. */
export async function avisarCancelamentoPeloProfissional(
  admin: Admin,
  r: { id: string; client_id: string; profissionalNome: string },
  desfecho: "cancelado_com_estorno" | "devolvido_a_fila" | "no_show_cliente",
) {
  const cat = await categoria(admin, r.id);
  const nome = r.profissionalNome.split(" ")[0] || "O profissional";
  const link = linkDoPedido("cliente", r.id);
  const textos = {
    cancelado_com_estorno: {
      titulo: `${nome} cancelou o seu serviço`,
      texto: `O serviço de ${cat} foi cancelado pelo profissional. O valor pago volta integralmente para você, e a data marcada saiu do calendário.`,
      cta: "Ver o pedido",
    },
    devolvido_a_fila: {
      titulo: `${nome} desistiu do seu serviço`,
      texto: `O seu pedido de ${cat} voltou a receber propostas de outros profissionais. Nada foi cobrado.`,
      cta: "Ver novas propostas",
    },
    no_show_cliente: {
      titulo: "Serviço cancelado por ausência no local",
      texto: `${nome} registrou que não encontrou ninguém no endereço e horário combinados. Pela política de cancelamento, parte do valor fica com o profissional; o restante volta para você. Se não foi isso, fale com o suporte.`,
      cta: "Ver o pedido",
    },
  }[desfecho];
  await avisar(admin, r.client_id, { ...textos, alerta: "Serviço cancelado", link });
}

/**
 * A equipe decidiu um valor retido (estorno pelo painel): as duas partes sabem
 * (Cancelamento, 9). ⚠️ Não cita denúncia: o denunciado não sabe que ela existe.
 */
export async function avisarEstorno(
  admin: Admin,
  r: { id: string; client_id: string; provider_id: string | null; estorno: number; liquido: number; method: string | null },
) {
  const cat = await categoria(admin, r.id);
  const temEstorno = r.estorno > 0;
  await Promise.all([
    avisar(admin, r.client_id, {
      titulo: temEstorno ? `Estorno de ${brl(r.estorno)} aprovado` : "Análise do pagamento concluída",
      texto: temEstorno
        ? `A equipe Fixly analisou o serviço de ${cat} e aprovou o estorno de ${brl(r.estorno)}. Prazo: ${prazoDoReembolso(r.method)}.`
        : `A equipe Fixly analisou o serviço de ${cat} e liberou o valor retido para o profissional.`,
      cta: "Ver o serviço",
      link: linkDoPedido("cliente", r.id),
    }),
    r.provider_id
      ? avisar(admin, r.provider_id, {
          titulo: "Análise do pagamento concluída",
          texto:
            r.liquido > 0
              ? `A equipe Fixly analisou o serviço de ${cat}. ${temEstorno ? `${brl(r.estorno)} voltam para o cliente e ` : ""}${brl(r.liquido)} ficam para você.`
              : `A equipe Fixly analisou o serviço de ${cat} e devolveu o valor ao cliente.`,
          cta: "Ver meus trabalhos",
          link: "/app/prestador/trabalho",
        })
      : null,
  ]);
}
