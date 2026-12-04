-- ============================================================
--  0044 — POSIÇÃO AO VIVO DO PROFISSIONAL "A CAMINHO" (Express)
--
--  Antes o mapa do Express era uma ANIMAÇÃO: o boneco saía da base do
--  profissional e "chegava" sozinho em 8 segundos, com um botão "Pular
--  animação". O cliente via alguém chegando que nem tinha saído.
--
--  Agora o celular do profissional manda a posição real (GPS do navegador)
--  enquanto o pedido está `a_caminho`, e o cliente vê o ponto se mexer pelo
--  Realtime.
--
--  PRIVACIDADE — a posição de uma pessoa é dado sensível:
--    • UMA linha por pedido (a última posição), não um histórico de trajeto;
--    • só o CLIENTE do pedido e o próprio profissional leem, e só enquanto o
--      pedido está `a_caminho`;
--    • quando o status sai de `a_caminho` (chegou, cancelou), a linha é
--      APAGADA por trigger — não sobra rastro para depois.
-- ============================================================

create table if not exists public.posicao_ao_vivo (
  request_id    uuid primary key references public.service_requests(id) on delete cascade,
  provider_id   uuid not null references public.profiles(id) on delete cascade,
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  precisao_m    real,
  atualizado_em timestamptz not null default now()
);

alter table public.posicao_ao_vivo enable row level security;

drop policy if exists posicao_select on public.posicao_ao_vivo;
create policy posicao_select on public.posicao_ao_vivo for select using (
  exists (
    select 1 from public.service_requests r
     where r.id = request_id
       and r.status = 'a_caminho'
       and (r.client_id = auth.uid() or r.provider_id = auth.uid())
  )
);

-- só o profissional DO pedido, e só a caminho
drop policy if exists posicao_insert on public.posicao_ao_vivo;
create policy posicao_insert on public.posicao_ao_vivo for insert to authenticated with check (
  provider_id = auth.uid()
  and exists (
    select 1 from public.service_requests r
     where r.id = request_id and r.provider_id = auth.uid() and r.status = 'a_caminho'
  )
);
drop policy if exists posicao_update on public.posicao_ao_vivo;
create policy posicao_update on public.posicao_ao_vivo for update to authenticated
  using (provider_id = auth.uid())
  with check (
    provider_id = auth.uid()
    and exists (
      select 1 from public.service_requests r
       where r.id = request_id and r.provider_id = auth.uid() and r.status = 'a_caminho'
    )
  );

-- saiu de "a caminho" = some a posição
create or replace function public.fixly_apaga_posicao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'a_caminho' and new.status is distinct from 'a_caminho' then
    delete from public.posicao_ao_vivo where request_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_apaga_posicao on public.service_requests;
create trigger trg_apaga_posicao
  after update of status on public.service_requests
  for each row execute function public.fixly_apaga_posicao();

-- Realtime (o mesmo bloco idempotente da 0024)
do $$
begin
  alter publication supabase_realtime add table public.posicao_ao_vivo;
exception
  when duplicate_object then null;
  when others then
    raise notice 'Realtime não configurado neste banco: %', sqlerrm;
end $$;
