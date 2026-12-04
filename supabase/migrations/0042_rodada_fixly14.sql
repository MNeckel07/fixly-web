-- ============================================================
--  0042 — RODADA FIXLY 14 / 14.2 / 14.3  (dez/2026)
--
--  Quatro coisas, todas aditivas para o código antigo (o app publicado hoje
--  continua funcionando com esta migração aplicada):
--
--   1. PII esquecida em `profiles` (achado de segurança da rodada)
--   2. Saldo do prestador passa a contar o ADIANTAMENTO liberado
--   3. Portfólio: fotos em destaque (as 8 do perfil) e vídeo
--   4. Empreiteiros: logo da empresa e vídeo na galeria
-- ============================================================


-- ------------------------------------------------------------
-- 1. PII QUE FICOU PARA TRÁS EM `profiles`
--
--  A 0006 moveu os dados sensíveis para `profiles_private`, mas migrações
--  posteriores (`add column if not exists`) recriaram as colunas na tabela
--  pública — e `profiles` de prestador aprovado é legível por QUALQUER um
--  (`prof_select`, inclusive anônimo: é o que faz o perfil público funcionar).
--
--  Medido em 03/12/2026: só uma estava preenchida — a chave Pix da conta de
--  teste do prestador, que é o telefone do dono. O código atual não lê nem
--  grava nenhuma delas em `profiles` (cadastro e perfil escrevem só na
--  privada; `getProfile` mescla a privada por cima).
--
--  Antes de remover, o que existir é COPIADO para a privada onde lá estiver
--  vazio — nenhum dado se perde.
-- ------------------------------------------------------------
do $$
declare
  col text;
  cols text[] := array[
    'birth_date','rg','gender','address','address_number','complement',
    'neighborhood','zip_code','bank_name','bank_agency','bank_account',
    'bank_account_type','pix_key'
  ];
begin
  foreach col in array cols loop
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'profiles' and column_name = col) then
      execute format(
        'update public.profiles_private pp
            set %1$I = p.%1$I
           from public.profiles p
          where p.id = pp.id and pp.%1$I is null and p.%1$I is not null', col);
      execute format('alter table public.profiles drop column %I', col);
    end if;
  end loop;
end $$;


-- ------------------------------------------------------------
-- 2. O ADIANTAMENTO ENTRA NO DISPONÍVEL
--
--  Relato (Fixly 14, pág. 6): "coloquei 12 centavos de adiantamento, mas ele
--  não pingou na conta antes do resto, ficou junto".
--
--  A versão da 0034 tinha `disponivel = liberado − sacado`: o adiantamento
--  liberado era SOMADO numa coluna à parte e nunca virava saque. E "em
--  serviço" mostrava o líquido INTEIRO do serviço retido, contando de novo a
--  parte que já tinha sido adiantada.
--
--  O que o profissional recebe adiantado é o líquido da parcela, a mesma conta
--  de `paymentBreakdown` (lib/pricing.ts → providerUpfront):
--
--      adiantamento − comissão proporcional − taxa de adiantamento
--      = advance_amount − fee × advance_pct/100 − advance_fee
--
--  (R$ 1,00 com 15%: 0,15 − 0,0225 − 0,01 = 0,12 — os "12 centavos".)
--
--  Regras:
--   • serviço RETIDO com adiantamento liberado → a parcela vai para
--     `adiantado` (e entra no disponível); "em serviço" fica só com o resto;
--   • serviço LIBERADO → o líquido inteiro já está em `liberado` (que inclui
--     a parcela adiantada); nada de contar duas vezes;
--   • serviço REEMBOLSADO depois de adiantar → a parcela já saiu para o
--     profissional; continua contando como dele.
--
--  Partindo da versão VIVA (0034): mesmas checagens de sessão e de dono.
-- ------------------------------------------------------------
create or replace function public.provider_balance(p_provider uuid default null)
returns table (
  liberado numeric, a_liberar numeric, em_servico numeric,
  adiantado numeric, sacado numeric, disponivel numeric
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_provider uuid;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;

  v_provider := coalesce(p_provider, auth.uid());
  if v_provider <> auth.uid() and not public.is_admin() then
    raise exception 'Sem permissão';
  end if;

  return query
  with pays as (
    select p.*,
           case when p.advance_released_at is not null
                then greatest(
                       coalesce(p.advance_amount, 0)
                       - coalesce(p.fee, 0) * coalesce(p.advance_pct, 0) / 100.0
                       - coalesce(p.advance_fee, 0),
                       0)
                else 0 end as parcela_adiantada
      from public.payments p
      join public.service_requests r on r.id = p.request_id
     where r.provider_id = v_provider
  ),
  agg as (
    select
      coalesce(sum(case when status = 'liberado'
                         and coalesce(available_at, released_at, created_at) <= now()
                        then provider_net else 0 end), 0) as liberado,
      coalesce(sum(case when status = 'liberado'
                         and coalesce(available_at, released_at, created_at) > now()
                        then provider_net else 0 end), 0) as a_liberar,
      coalesce(sum(case when status = 'retido'
                        then greatest(provider_net - parcela_adiantada, 0) else 0 end), 0) as em_servico,
      coalesce(sum(case when status in ('retido', 'reembolsado')
                        then parcela_adiantada else 0 end), 0) as adiantado
      from pays
  ),
  wd as (
    select coalesce(sum(amount), 0) as sacado
      from public.withdrawals
     where provider_id = v_provider and status <> 'recusado'
  )
  select round(agg.liberado, 2), round(agg.a_liberar, 2), round(agg.em_servico, 2),
         round(agg.adiantado, 2), wd.sacado,
         round(greatest(agg.liberado + agg.adiantado - wd.sacado, 0), 2) as disponivel
    from agg, wd;
end;
$$;
revoke all on function public.provider_balance(uuid) from public, anon;
grant execute on function public.provider_balance(uuid) to authenticated, service_role;


-- ------------------------------------------------------------
-- 3. PORTFÓLIO: AS 8 DO PERFIL + VÍDEO
--
--  Fixly 14, pág. 4: "no profiler dá para deixar aparecendo 8 fotos, da
--  escolha do cara, daí o buraco da 9ª seria um mais que leva para todas".
--  Fixly 14.3: "permitir colocar vídeo no perfil do prestador e na empresa".
--
--  `featured` é a escolha dele (no máximo 8 — conferido no gatilho, porque a
--  policy `pi_write` deixa o dono escrever direto na tabela). `media_type`
--  diz como desenhar o arquivo; o bucket `portfolio` já aceita qualquer tipo.
-- ------------------------------------------------------------
alter table public.portfolio_items
  add column if not exists featured boolean not null default false,
  add column if not exists media_type text not null default 'image';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'portfolio_items_media_type_check') then
    alter table public.portfolio_items
      add constraint portfolio_items_media_type_check check (media_type in ('image', 'video'));
  end if;
end $$;

create or replace function public.fixly_limite_destaques()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.featured and (tg_op = 'INSERT' or not old.featured) then
    if (select count(*) from public.portfolio_items
         where provider_id = new.provider_id and featured and id <> new.id) >= 8 then
      raise exception 'Você já escolheu 8 destaques. Tire um para escolher outro.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_limite_destaques on public.portfolio_items;
create trigger trg_limite_destaques
  before insert or update of featured on public.portfolio_items
  for each row execute function public.fixly_limite_destaques();

alter table public.empreiteiro_items
  add column if not exists media_type text not null default 'image';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'empreiteiro_items_media_type_check') then
    alter table public.empreiteiro_items
      add constraint empreiteiro_items_media_type_check check (media_type in ('image', 'video'));
  end if;
end $$;


-- ------------------------------------------------------------
-- 4. EMPREITEIROS: LOGO DA EMPRESA
--
--  Fixly 14.2: "colocar a possibilidade de trocar a foto de perfil". O card
--  mostrava o ícone da categoria no lugar de uma foto. O arquivo vai para o
--  bucket público `avatars` (é vitrine, como a foto do profissional).
-- ------------------------------------------------------------
alter table public.empreiteiros
  add column if not exists logo_path text;
