-- ============================================================
--  0048 — TROFÉUS: A MESMA CONTA DO PERFIL (Fixly 16 – Pendências, item 1)
--
--  O perfil público mostra `profiles.jobs_done` (soma 1 a cada serviço que vira
--  `concluido`, trigger `on_request_completed`). As Conquistas contavam por
--  fora: concluído E com pagamento `liberado`. As duas contas divergiam sempre
--  que o serviço rodou sem cobrança (Selo Fix, `no_charge`):
--    · Arthur: perfil 7, Conquistas "6 de 10";
--    · João Mendes: perfil 152, nenhum troféu — e sem troféu o card
--      "Ver premiações do perfil" não aparece.
--
--  Decisão do dono: "tem que bater". Passa a existir UM número só, o do perfil.
--  Um serviço só vira `concluido` depois que o pagamento é liberado (aprovação
--  do cliente ou liberação automática do 7º dia); cancelado e reembolsado nunca
--  chegam lá. `jobs_done` é protegido pelo guard_profile_changes: o prestador
--  não consegue aumentar o próprio número.
--
--  Continua valendo da 0046: o troféu é permanente, marcos pulados entregam os
--  intermediários e a concessão é idempotente.
--
--  Ordem dos gatilhos em service_requests (alfabética): `trg_request_completed`
--  soma o jobs_done ANTES de `trg_trofeus_servico` conceder. Não renomear.
-- ============================================================

create or replace function public.fixly_servicos_para_trofeu(p_profile uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select jobs_done from public.profiles where id = p_profile), 0)::int;
$$;
revoke all on function public.fixly_servicos_para_trofeu(uuid) from public, anon, authenticated;

-- entrega o que a conta nova já alcança (`visto_em` NULL: comemora no próximo acesso)
select public.fixly_conceder_trofeus(id) from public.profiles where role = 'prestador';
