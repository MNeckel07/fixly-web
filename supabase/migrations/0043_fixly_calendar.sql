-- ============================================================
--  0043 — FIXLY CALENDAR (agenda pelo chat, lembretes, calendário)
--
--  Especificação: "Fixly Calendar.pdf" (Ideia do Projeto). Resumo:
--    • o PROFISSIONAL toca em "Marcar data" no chat e manda um card com
--      título, endereço, valor e um ou mais dias;
--    • o CLIENTE responde no próprio card: Confirmar ou Outra data;
--    • só CONFIRMADO entra no calendário dos dois e gera lembrete;
--    • cada um escolhe os SEUS lembretes (padrão: 1 dia e 1 hora antes);
--    • o profissional marca dias indisponíveis, que aparecem bloqueados
--      quando alguém vai propor data.
--
--  QUEM ESCREVE: só o servidor (server actions com a chave de serviço, depois
--  de conferir a sessão e o papel). As tabelas têm RLS de LEITURA para as duas
--  pontas e nenhuma política de escrita — o mesmo desenho dos pagamentos. A
--  exceção é `agenda_indisponivel`, que é do próprio profissional e não afeta
--  mais ninguém.
--
--  O VALOR NÃO É GRAVADO AQUI. "Se mudar, faz nova proposta e o card atualiza
--  sozinho" (PDF, pág. 1): o card lê `service_requests.final_price` (ou a
--  proposta aceita) na hora de mostrar. Gravar o valor seria criar uma segunda
--  verdade sobre o preço, fadada a divergir.
--
--  O STATUS "CONCLUÍDO" TAMBÉM NÃO: vem do pedido (`service_requests.status`).
--  O agendamento só sabe o que é dele: aguardando, confirmado, outra_data,
--  substituido (reagendado) e cancelado.
-- ============================================================

create table if not exists public.agendamentos (
  id              uuid primary key default gen_random_uuid(),
  request_id      uuid not null references public.service_requests(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  provider_id     uuid not null references public.profiles(id) on delete cascade,
  client_id       uuid not null references public.profiles(id) on delete cascade,
  titulo          text not null check (char_length(btrim(titulo)) between 1 and 120),
  status          text not null default 'aguardando'
                  check (status in ('aguardando', 'confirmado', 'outra_data', 'substituido', 'cancelado')),
  -- "Outra data": o que o cliente sugeriu, em texto livre e curto
  sugestao        text check (sugestao is null or char_length(sugestao) <= 300),
  respondido_em   timestamptz,
  cancelado_por   uuid references public.profiles(id),
  cancelado_em    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Um agendamento VIVO por pedido e profissional: reagendar substitui o
-- anterior. Por profissional (e não só por pedido) porque, no orçamento, o
-- cliente conversa com vários antes de fechar com um.
create unique index if not exists agendamento_vivo_por_pedido
  on public.agendamentos (request_id, provider_id)
  where status in ('aguardando', 'confirmado');
create index if not exists idx_agendamentos_provider on public.agendamentos (provider_id);
create index if not exists idx_agendamentos_client   on public.agendamentos (client_id);

-- Serviço de vários dias = várias linhas (dias seguidos ou pulados: "esperar secar").
create table if not exists public.agendamento_dias (
  id             uuid primary key default gen_random_uuid(),
  agendamento_id uuid not null references public.agendamentos(id) on delete cascade,
  inicio         timestamptz not null,
  duracao_min    int not null default 120 check (duracao_min between 15 and 960),
  unique (agendamento_id, inicio)
);
create index if not exists idx_agendamento_dias_inicio on public.agendamento_dias (inicio);

-- Lembretes de CADA usuário em CADA agendamento. Sem linha = padrão (1 dia e
-- 1 hora). As opções são as do PDF: 30 min, 1 h, 2 h, 1 dia, 2 dias.
create table if not exists public.agendamento_lembretes (
  agendamento_id uuid not null references public.agendamentos(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  offsets_min    int[] not null default '{1440,60}'
                 check (offsets_min <@ array[30, 60, 120, 1440, 2880]),
  primary key (agendamento_id, user_id)
);

-- O que já foi enviado — o cron roda a cada 10 min e não pode repetir.
-- Amarrado ao DIA: reagendar cria dias novos, e os lembretes recomeçam.
create table if not exists public.agenda_lembretes_enviados (
  dia_id     uuid not null references public.agendamento_dias(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  offset_min int not null,
  enviado_em timestamptz not null default now(),
  primary key (dia_id, user_id, offset_min)
);

-- "Segurar o dedo num dia vazio: Marcar como indisponível" (PDF, pág. 3).
create table if not exists public.agenda_indisponivel (
  provider_id uuid not null references public.profiles(id) on delete cascade,
  dia         date not null,
  created_at  timestamptz not null default now(),
  primary key (provider_id, dia)
);

-- O card mora numa mensagem do chat.
alter table public.messages
  add column if not exists agendamento_id uuid references public.agendamentos(id) on delete set null;

-- ── RLS ─────────────────────────────────────────────────────
alter table public.agendamentos              enable row level security;
alter table public.agendamento_dias          enable row level security;
alter table public.agendamento_lembretes     enable row level security;
alter table public.agenda_lembretes_enviados enable row level security;
alter table public.agenda_indisponivel       enable row level security;

drop policy if exists agendamentos_select on public.agendamentos;
create policy agendamentos_select on public.agendamentos for select using (
  provider_id = auth.uid() or client_id = auth.uid() or public.is_admin()
);

drop policy if exists agendamento_dias_select on public.agendamento_dias;
create policy agendamento_dias_select on public.agendamento_dias for select using (
  exists (
    select 1 from public.agendamentos a
     where a.id = agendamento_id
       and (a.provider_id = auth.uid() or a.client_id = auth.uid() or public.is_admin())
  )
);

-- cada um só vê os PRÓPRIOS lembretes ("mudar os do prestador não altera os do cliente")
drop policy if exists agendamento_lembretes_select on public.agendamento_lembretes;
create policy agendamento_lembretes_select on public.agendamento_lembretes for select using (
  user_id = auth.uid()
);

-- agenda_lembretes_enviados: sem política nenhuma — só o servidor lê e grava.

-- Dia indisponível é só uma data, sem motivo nem detalhe: qualquer usuário
-- logado pode ver (o cliente precisa enxergar ao sugerir "outra data").
drop policy if exists agenda_indisponivel_select on public.agenda_indisponivel;
create policy agenda_indisponivel_select on public.agenda_indisponivel for select to authenticated using (true);
drop policy if exists agenda_indisponivel_insert on public.agenda_indisponivel;
create policy agenda_indisponivel_insert on public.agenda_indisponivel for insert to authenticated
  with check (provider_id = auth.uid());
drop policy if exists agenda_indisponivel_delete on public.agenda_indisponivel;
create policy agenda_indisponivel_delete on public.agenda_indisponivel for delete to authenticated
  using (provider_id = auth.uid());

-- ── LEMBRETES: o cron puxa o gatilho, o app manda o e-mail ──
--  Mesmo desenho da 0032 (escrow): a regra e o texto ficam num lugar só, a
--  rota `/api/cron/agenda`, que exige `Authorization: Bearer <CRON_SECRET>`
--  (segredo no Vault, `fixly_cron_secret` — o mesmo da 0032).
--
--  ⚠️ JANELA IGUAL À DO KEEP-ALIVE (0031): a cada 10 min das 6h às 23h50 de
--  Brasília (`0-2,9-23` em UTC). Fora dela o site hiberna; acordá-lo de
--  madrugada só para lembrete gastaria hora gratuita. A rota sabe disso: na
--  última rodada da noite ela antecipa os lembretes que venceriam até as 6h.
select cron.unschedule('fixly-agenda-lembretes')
 where exists (select 1 from cron.job where jobname = 'fixly-agenda-lembretes');

select cron.schedule(
  'fixly-agenda-lembretes',
  '*/10 0-2,9-23 * * *',
  $$
  select net.http_post(
    url     := 'https://fixly.company/api/cron/agenda',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization',
                 'Bearer ' || coalesce(
                   (select decrypted_secret from vault.decrypted_secrets
                     where name = 'fixly_cron_secret'), '')
               ),
    timeout_milliseconds := 60000
  )
  $$
);
