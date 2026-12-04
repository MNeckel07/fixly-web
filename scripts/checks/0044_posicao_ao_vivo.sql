select 'tabela' as prova, count(*) as n from information_schema.tables where table_schema='public' and table_name='posicao_ao_vivo';
select 'politicas' as prova, count(*) as n from pg_policies where schemaname='public' and tablename='posicao_ao_vivo';
select 'trigger' as prova, count(*) as n from pg_trigger where tgname='trg_apaga_posicao';
select 'realtime' as prova, count(*) as n from pg_publication_tables where pubname='supabase_realtime' and tablename='posicao_ao_vivo';
