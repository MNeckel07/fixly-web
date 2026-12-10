-- ============================================================
--  0045 — RODADA FIXLY 15
--
--  Fonte: "Fixly 15.pdf" (Ideia do Projeto). Plano em docs/12-rodada-fixly-15.md.
--  Tudo ADITIVO: coluna nova anulável, tabela nova, trigger novo. Código antigo
--  segue funcionando com o banco novo (pode aplicar antes do deploy).
--
--   1. Capa do vídeo (`poster_path`) no portfólio e na empresa.
--   2. Material do serviço (`service_requests.material`).
--   3. Agenda: quem PROPÔS a data (`agendamentos.proposto_por`) — o cliente
--      também passa a propor e a responder "outra data" com dias, não só texto.
--   4. Serviço cancelado (ou devolvido à fila) cancela a agenda dele.
--   5. Notificações no app (`notificacoes`) — o sininho vermelho.
-- ============================================================

-- ── 1. capa do vídeo ────────────────────────────────────────
alter table public.portfolio_items  add column if not exists poster_path text;
alter table public.empreiteiro_items add column if not exists poster_path text;

-- ── 2. material ─────────────────────────────────────────────
--  cliente  = "eu já tenho o material"
--  profissional = "o profissional traz o material"
--  combinar = "a combinar" (padrão quando a pessoa não escolhe: NULL)
alter table public.service_requests
  add column if not exists material text
  check (material is null or material in ('cliente', 'profissional', 'combinar'));

-- ── 3. quem propôs a data ───────────────────────────────────
alter table public.agendamentos
  add column if not exists proposto_por uuid references public.profiles(id);
update public.agendamentos set proposto_por = provider_id where proposto_por is null;

-- ── 4. serviço encerrado leva a agenda junto ────────────────
--  Antes: cancelar o serviço deixava o card "confirmado" no calendário dos dois
--  (Fixly 15, pág. 7). A tela escondia pelo status do pedido em alguns lugares
--  e não em outros. Aqui a regra mora no banco e vale para TODO caminho de
--  cancelamento (cliente, profissional, no-show, conta excluída, admin):
--    • pedido → 'cancelado': cancela todo agendamento vivo do pedido;
--    • profissional sai do pedido (devolvido à fila): cancela os dele;
--    • cliente fecha com um profissional: cancela os dos outros candidatos.
create or replace function public.fixly_agenda_segue_pedido()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado' then
    update public.agendamentos
       set status = 'cancelado',
           cancelado_por = coalesce(new.cancelled_by, cancelado_por),
           cancelado_em = now(),
           updated_at = now()
     where request_id = new.id
       and status in ('aguardando', 'confirmado', 'outra_data');
  elsif new.provider_id is distinct from old.provider_id then
    -- saiu quem estava (desistiu / devolvido à fila) OU o cliente fechou com
    -- um profissional: a data de quem ficou de fora deixa de valer
    update public.agendamentos
       set status = 'cancelado', cancelado_em = now(), updated_at = now()
     where request_id = new.id
       and provider_id is distinct from new.provider_id
       and status in ('aguardando', 'confirmado', 'outra_data');
  end if;
  return new;
end $$;

drop trigger if exists trg_agenda_segue_pedido on public.service_requests;
create trigger trg_agenda_segue_pedido
  after update of status, provider_id on public.service_requests
  for each row execute function public.fixly_agenda_segue_pedido();

-- o que já ficou para trás (pedidos cancelados antes desta migração)
update public.agendamentos a
   set status = 'cancelado', cancelado_em = coalesce(a.cancelado_em, now()), updated_at = now()
  from public.service_requests r
 where r.id = a.request_id
   and r.status = 'cancelado'
   and a.status in ('aguardando', 'confirmado', 'outra_data');

-- ── 5. notificações no app ──────────────────────────────────
--  Uma linha por aviso. QUEM ESCREVE: só o servidor (chave de serviço, depois
--  de conferir o destinatário no banco — `lib/notificacoes.ts`). O usuário lê
--  as suas e marca como lidas; não cria nem apaga.
create table if not exists public.notificacoes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  tipo       text not null,
  titulo     text not null check (char_length(titulo) <= 140),
  corpo      text check (corpo is null or char_length(corpo) <= 400),
  link       text check (link is null or (link like '/%' and char_length(link) <= 300)),
  urgente    boolean not null default false,
  lida_em    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_notificacoes_user on public.notificacoes (user_id, created_at desc);
create index if not exists idx_notificacoes_nao_lidas on public.notificacoes (user_id) where lida_em is null;

alter table public.notificacoes enable row level security;

drop policy if exists notificacoes_select on public.notificacoes;
create policy notificacoes_select on public.notificacoes for select using (user_id = auth.uid());

-- só dá para mexer na PRÓPRIA linha, e o trigger abaixo garante que só o
-- `lida_em` muda (sem ele, a pessoa poderia reescrever o texto do aviso)
drop policy if exists notificacoes_update on public.notificacoes;
create policy notificacoes_update on public.notificacoes for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.fixly_notificacao_so_lida()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() is distinct from 'service_role' and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    if new.user_id is distinct from old.user_id or new.tipo is distinct from old.tipo
       or new.titulo is distinct from old.titulo or new.corpo is distinct from old.corpo
       or new.link is distinct from old.link or new.urgente is distinct from old.urgente
       or new.created_at is distinct from old.created_at then
      raise exception 'Só é possível marcar a notificação como lida.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_notificacao_so_lida on public.notificacoes;
create trigger trg_notificacao_so_lida
  before update on public.notificacoes
  for each row execute function public.fixly_notificacao_so_lida();

do $$ begin
  alter publication supabase_realtime add table public.notificacoes;
exception when duplicate_object then null;
end $$;
