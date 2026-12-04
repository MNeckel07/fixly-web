select 'tabelas' as prova, count(*) as n from information_schema.tables
 where table_schema='public' and table_name in ('agendamentos','agendamento_dias','agendamento_lembretes','agenda_lembretes_enviados','agenda_indisponivel');
select 'messages.agendamento_id' as prova, count(*) as n from information_schema.columns
 where table_schema='public' and table_name='messages' and column_name='agendamento_id';
select 'rls ligada' as prova, count(*) as n from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname like 'agend%' and c.relrowsecurity;
select 'politicas' as prova, count(*) as n from pg_policies where schemaname='public' and tablename like 'agend%';
select 'cron' as prova, jobname, schedule from cron.job where jobname='fixly-agenda-lembretes';
select 'oferta lembretes ok' as prova, (array[1440,60] <@ array[30,60,120,1440,2880]) as ok, (array[45] <@ array[30,60,120,1440,2880]) as invalido;
