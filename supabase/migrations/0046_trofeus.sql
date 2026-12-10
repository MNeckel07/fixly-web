-- ============================================================
--  0046 — TROFÉUS DO PRESTADOR
--
--  Pacote "fixly-trofeus" (Ideia do Projeto/fixly-trofeus/LEIA-ME.md):
--    · Serviços concluídos: 10, 50, 100, 500, 1000  (taça de ferramentas)
--    · Tempo de Fixly:      1, 5, 10 anos           (calendário de mesa)
--
--  ⚠️ INDEPENDENTE da 0045 (Fixly 15): só cria coisa nova, não mexe em nada
--  que a 0045 redefine. Pode ser aplicada antes ou depois dela.
--
--  Regras que moram AQUI (e não na tela), para valer em qualquer caminho:
--    1. O troféu é PERMANENTE — por isso vira LINHA numa tabela, e não um
--       cálculo na hora. Um estorno depois do 100º serviço derruba a contagem,
--       mas o troféu fica (o Selo Fixly é que pode ser perdido).
--    2. Conta o serviço CONCLUÍDO com pagamento LIBERADO ao prestador. Disputa
--       segura o dinheiro como `retido`, então só passa a contar quando for
--       resolvida a favor dele (= liberado). Reembolsado nunca conta.
--       Express conta igual; várias datas de execução = um serviço só.
--    3. Tempo conta da APROVAÇÃO do cadastro (`reviewed_at`, gravado pelo
--       approveProfile), no dia do aniversário (fuso de São Paulo), com a
--       conta ativa — suspensa ou excluída não recebe.
--    4. Marcos pulados (contagem retroativa) entregam os intermediários.
-- ============================================================

create table if not exists public.trofeus_conquistados (
  profile_id     uuid not null references public.profiles(id) on delete cascade,
  trofeu_id      text not null check (trofeu_id in (
                   'servicos-10','servicos-50','servicos-100','servicos-500','servicos-1000',
                   'tempo-1-ano','tempo-5-anos','tempo-10-anos')),
  conquistado_em timestamptz not null default now(),
  -- quando o prestador viu a comemoração; NULL = ainda vai ver
  visto_em       timestamptz,
  primary key (profile_id, trofeu_id)
);

comment on table public.trofeus_conquistados is
  'Troféus do prestador (permanentes). Só escritos por fixly_conceder_trofeus (security definer).';

alter table public.trofeus_conquistados enable row level security;

-- O dono vê os seus (com `visto_em`); a vitrine pública passa pela função
-- `fixly_trofeus_publicos`, que devolve só o que o perfil público precisa.
drop policy if exists trofeus_dono_le on public.trofeus_conquistados;
create policy trofeus_dono_le on public.trofeus_conquistados
  for select using (profile_id = auth.uid() or public.is_admin());

-- nenhuma policy de insert/update/delete: só as funções abaixo escrevem.

-- ── Contagem ────────────────────────────────────────────────
create or replace function public.fixly_servicos_para_trofeu(p_profile uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int
    from public.service_requests r
   where r.provider_id = p_profile
     and r.status = 'concluido'
     and exists (select 1 from public.payments p
                  where p.request_id = r.id and p.status = 'liberado')
     and not exists (select 1 from public.payments p
                      where p.request_id = r.id and p.status = 'reembolsado');
$$;

-- ── Concessão (idempotente: pode rodar quantas vezes quiser) ────
create or replace function public.fixly_conceder_trofeus(p_profile uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_prof   record;
  v_serv   int;
  v_anos   int;
  v_novos  int := 0;
  n        int;
begin
  select id, role, status, active, deleted_at, coalesce(reviewed_at, created_at) as desde
    into v_prof
    from public.profiles where id = p_profile;
  if not found or v_prof.role <> 'prestador' then return 0; end if;

  v_serv := public.fixly_servicos_para_trofeu(p_profile);
  insert into public.trofeus_conquistados (profile_id, trofeu_id)
  select p_profile, 'servicos-' || m
    from unnest(array[10, 50, 100, 500, 1000]) as m
   where v_serv >= m
  on conflict do nothing;
  get diagnostics n = row_count;
  v_novos := v_novos + n;

  if v_prof.status = 'aprovado' and coalesce(v_prof.active, true) and v_prof.deleted_at is null then
    v_anos := extract(year from age(
      (now() at time zone 'America/Sao_Paulo')::date,
      (v_prof.desde at time zone 'America/Sao_Paulo')::date))::int;
    insert into public.trofeus_conquistados (profile_id, trofeu_id)
    select p_profile, t.id
      from (values (1, 'tempo-1-ano'), (5, 'tempo-5-anos'), (10, 'tempo-10-anos')) as t(anos, id)
     where v_anos >= t.anos
    on conflict do nothing;
    get diagnostics n = row_count;
    v_novos := v_novos + n;
  end if;

  return v_novos;
end $$;

revoke all on function public.fixly_conceder_trofeus(uuid) from public, anon, authenticated;
revoke all on function public.fixly_servicos_para_trofeu(uuid) from public, anon, authenticated;

-- ── Vitrine pública (só id + data, nada de `visto_em`) ──────────
create or replace function public.fixly_trofeus_publicos(p_profile uuid)
returns table (trofeu_id text, conquistado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select t.trofeu_id, t.conquistado_em
    from public.trofeus_conquistados t
    join public.profiles p on p.id = t.profile_id
   where t.profile_id = p_profile
     and p.role = 'prestador' and p.status = 'aprovado';
$$;
grant execute on function public.fixly_trofeus_publicos(uuid) to anon, authenticated;

-- ── Progresso do próprio prestador ("73 de 100 serviços") ────────
--  Mesma conta dos troféus — a barra e a concessão nunca discordam.
create or replace function public.fixly_meu_progresso_trofeus()
returns table (servicos int, aprovado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select public.fixly_servicos_para_trofeu(p.id),
         case when p.status = 'aprovado' then coalesce(p.reviewed_at, p.created_at) end
    from public.profiles p
   where p.id = auth.uid() and p.role = 'prestador';
$$;
revoke all on function public.fixly_meu_progresso_trofeus() from public, anon;
grant execute on function public.fixly_meu_progresso_trofeus() to authenticated;

-- ── O prestador marca a comemoração como vista ──────────────────
create or replace function public.fixly_marcar_trofeus_vistos()
returns void language sql security definer set search_path = public as $$
  update public.trofeus_conquistados
     set visto_em = now()
   where profile_id = auth.uid() and visto_em is null;
$$;
revoke all on function public.fixly_marcar_trofeus_vistos() from public, anon;
grant execute on function public.fixly_marcar_trofeus_vistos() to authenticated;

-- ════════════════════════════════════════════════════════════
--  GATILHOS
--
--  ⚠️ Um erro aqui NUNCA pode desfazer a liberação do dinheiro nem a
--  conclusão do serviço: a falha vira WARNING no log e o cron diário
--  (abaixo) entrega o troféu na madrugada seguinte.
-- ════════════════════════════════════════════════════════════
create or replace function public.fixly_trofeus_por_pagamento()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_prov uuid;
begin
  if new.status = 'liberado' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    begin
      select provider_id into v_prov from public.service_requests where id = new.request_id;
      if v_prov is not null then perform public.fixly_conceder_trofeus(v_prov); end if;
    exception when others then
      raise warning 'fixly_trofeus_por_pagamento(%): %', new.id, sqlerrm;
    end;
  end if;
  return null;
end $$;

drop trigger if exists trg_trofeus_pagamento on public.payments;
create trigger trg_trofeus_pagamento
  after insert or update of status on public.payments
  for each row execute function public.fixly_trofeus_por_pagamento();

create or replace function public.fixly_trofeus_por_servico()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'concluido' and old.status is distinct from new.status and new.provider_id is not null then
    begin
      perform public.fixly_conceder_trofeus(new.provider_id);
    exception when others then
      raise warning 'fixly_trofeus_por_servico(%): %', new.id, sqlerrm;
    end;
  end if;
  return null;
end $$;

drop trigger if exists trg_trofeus_servico on public.service_requests;
create trigger trg_trofeus_servico
  after update of status on public.service_requests
  for each row execute function public.fixly_trofeus_por_servico();

-- ════════════════════════════════════════════════════════════
--  CRON DIÁRIO — aniversários (e rede de segurança dos gatilhos)
--  03:15 UTC = 00:15 em São Paulo: o troféu de tempo chega NO dia.
-- ════════════════════════════════════════════════════════════
select cron.unschedule('fixly-trofeus-diario')
 where exists (select 1 from cron.job where jobname = 'fixly-trofeus-diario');

select cron.schedule(
  'fixly-trofeus-diario',
  '15 3 * * *',
  $$select public.fixly_conceder_trofeus(id) from public.profiles where role = 'prestador'$$
);

-- ════════════════════════════════════════════════════════════
--  CONTAGEM RETROATIVA (lançamento): quem já passou de algum marco recebe
--  agora todos os que alcançou. `visto_em` fica NULL de propósito — a
--  comemoração aparece no próximo acesso dele.
-- ════════════════════════════════════════════════════════════
select public.fixly_conceder_trofeus(id) from public.profiles where role = 'prestador';
