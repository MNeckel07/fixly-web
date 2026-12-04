-- Provas da 0042 (dentro da transação do ensaio; rollback no fim)
select 'pix_key fora de profiles' as prova,
       not exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='pix_key') as ok;
select 'chave Pix do teste preservada na privada' as prova,
       exists (select 1 from profiles_private where pix_key = '41991837845') as ok;
select set_config('request.jwt.claims', json_build_object('sub','1e87fd8e-d49a-4aea-a015-1d72a267e116','role','authenticated')::text, true) is not null as sessao_arthur;
select 'saldo Arthur' as prova, * from provider_balance(null);
select set_config('request.jwt.claims', json_build_object('sub','d456367b-d1d6-4525-9b72-11ad765636b2','role','authenticated')::text, true) is not null as sessao_teste;
select 'saldo prestador teste' as prova, * from provider_balance(null);
select set_config('request.jwt.claims', '', true) is not null as fim_sessao;
select provider_id, count(*) fotos from portfolio_items group by 1 order by 2 desc limit 3;
