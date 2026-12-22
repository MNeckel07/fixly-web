-- ════════════════════════════════════════════════════════════
--  0049 — Estorno pelo painel + escrita em `payments` fechada DE NOVO
--
--  1) 🔴 `pay_write`: a 0006 já deixava só o admin escrever em `payments`, mas
--     no banco vivo (21/12/2026) a policy era a da 0001 — provavelmente o
--     arquivo 0001 foi executado de novo depois. Resultado: qualquer cliente
--     logado, falando direto com a API do Supabase, mudava o valor do próprio
--     pagamento, criava um `liberado` sem pagar ou apagava a linha.
--     O app não usa isso: toda escrita em `payments` é da chave de servidor.
--
--  2) Colunas do estorno: a TRAVA (duas pessoas clicando juntas não estornam
--     duas vezes) e quem estornou.
--
--  Repetível. Não altera nenhuma linha existente.
-- ════════════════════════════════════════════════════════════

drop policy if exists pay_write on public.payments;
create policy pay_write on public.payments for all
  using (public.is_admin())
  with check (public.is_admin());

-- segundo cadeado: sem o privilégio, nem uma policy reaberta por engano deixa
-- escrever. A leitura (`pay_select`) continua igual.
revoke insert, update, delete, truncate on public.payments from anon, authenticated;

alter table public.payments
  add column if not exists refund_started_at timestamptz,
  add column if not exists refunded_at       timestamptz,
  add column if not exists refunded_by       uuid references public.profiles(id) on delete set null;

comment on column public.payments.refund_started_at is
  'Trava do estorno pelo painel: preenchida enquanto o gateway é chamado e mantida depois de concluído.';
