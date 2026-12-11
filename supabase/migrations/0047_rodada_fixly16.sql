-- ============================================================
--  0047 — RODADA FIXLY 16
--
--  Só ACRESCENTA (coluna nova com default, tabela nova, funções). Não muda
--  regra existente, então o código antigo segue funcionando com ela aplicada,
--  e o código novo tolera ela ausente (troféus caem no "maior peso"; o aceite
--  loga o erro e segue gravando em profiles.terms_version).
--
--  1. TROFÉUS EM DESTAQUE (item 2 do PDF): os 2 que o prestador escolhe para o
--     card "Ver premiações do perfil".
--  2. REGISTRO DE ACEITES (Termos de Uso, item 1): data, hora, IP, dispositivo
--     e versão de cada aceite — cadastro, atualização dos termos e contratação.
--     Só-de-inserção: ninguém altera nem apaga, nem o próprio usuário.
-- ============================================================

-- ── 1. Troféus em destaque ──────────────────────────────────
alter table public.trofeus_conquistados
  add column if not exists destaque boolean not null default false;

-- A vitrine pública passa a devolver `destaque`. Muda o tipo de retorno, então
-- precisa de DROP (create or replace não troca colunas de "returns table").
drop function if exists public.fixly_trofeus_publicos(uuid);
create function public.fixly_trofeus_publicos(p_profile uuid)
returns table (trofeu_id text, conquistado_em timestamptz, destaque boolean)
language sql stable security definer set search_path = public as $$
  select t.trofeu_id, t.conquistado_em, t.destaque
    from public.trofeus_conquistados t
    join public.profiles p on p.id = t.profile_id
   where t.profile_id = p_profile
     and p.role = 'prestador' and p.status = 'aprovado';
$$;
grant execute on function public.fixly_trofeus_publicos(uuid) to anon, authenticated;

-- Marca os destaques do PRÓPRIO usuário (no máximo 2). A tabela não tem
-- política de escrita: esta função é o único caminho.
create or replace function public.fixly_destacar_trofeus(p_ids text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'sem sessão' using errcode = '28000';
  end if;
  if coalesce(array_length(p_ids, 1), 0) > 2 then
    raise exception 'no máximo 2 troféus em destaque' using errcode = '22023';
  end if;
  update public.trofeus_conquistados
     set destaque = (trofeu_id = any(coalesce(p_ids, '{}')))
   where profile_id = v_uid
     and destaque is distinct from (trofeu_id = any(coalesce(p_ids, '{}')));
end $$;
revoke all on function public.fixly_destacar_trofeus(text[]) from public, anon;
grant execute on function public.fixly_destacar_trofeus(text[]) to authenticated;

-- ── 2. Registro de aceites ──────────────────────────────────
--  Sem FK para profiles de propósito: a prova do aceite sobrevive ao
--  encerramento da conta (Privacidade 3.1: "vigência + prazo prescricional").
create table if not exists public.aceites_legais (
  id          bigint generated always as identity primary key,
  profile_id  uuid not null,
  versao      text not null,
  contexto    text not null check (contexto in ('cadastro', 'atualizacao', 'contratacao')),
  -- contratação: o pedido (service_requests.id) em que o resumo foi exibido
  referencia  uuid,
  aceito_em   timestamptz not null default now(),
  -- IP que o servidor considerou (CF-Connecting-IP ou o último salto do
  -- X-Forwarded-For, que é o que o proxy do Render viu) + a cadeia inteira
  ip          text,
  ip_cadeia   text,
  user_agent  text
);
create index if not exists aceites_legais_profile_idx on public.aceites_legais (profile_id, aceito_em desc);

comment on table public.aceites_legais is
  'Prova de aceite dos documentos jurídicos (Termos item 1). Só-de-inserção, gravada pelo servidor.';

alter table public.aceites_legais enable row level security;

drop policy if exists aceites_dono_le on public.aceites_legais;
create policy aceites_dono_le on public.aceites_legais
  for select using (profile_id = auth.uid() or public.is_admin());
-- nenhuma política de escrita: só a chave de serviço (server action) insere.
revoke insert, update, delete, truncate on public.aceites_legais from anon, authenticated;

-- Só-de-inserção até para a chave de serviço: UPDATE e DELETE são recusados.
create or replace function public.fixly_aceite_imutavel()
returns trigger language plpgsql as $$
begin
  raise exception 'aceites_legais é só-de-inserção' using errcode = '42501';
end $$;
drop trigger if exists aceites_legais_imutavel on public.aceites_legais;
create trigger aceites_legais_imutavel
  before update or delete on public.aceites_legais
  for each row execute function public.fixly_aceite_imutavel();
