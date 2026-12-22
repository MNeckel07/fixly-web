select policyname, cmd, qual, with_check from pg_policies where tablename = 'payments';
select grantee, string_agg(privilege_type, ',') as pode from information_schema.role_table_grants
 where table_name = 'payments' and grantee in ('anon', 'authenticated', 'service_role') group by 1;
select column_name, data_type from information_schema.columns
 where table_name = 'payments' and column_name in ('refund_started_at', 'refunded_at', 'refunded_by');
-- como CLIENTE logado do pedido: lê o seu, não escreve
create temp table prova(teste text, resultado text);
do $$
declare v_req uuid; v_cli uuid; n int;
begin
  select r.id, r.client_id into v_req, v_cli from public.payments p join public.service_requests r on r.id = p.request_id
   where p.status = 'retido' limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_cli, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.payments where request_id = v_req;
  reset role; insert into prova values ('cliente lê o próprio', n::text || ' linha(s)'); set local role authenticated;
  begin update public.payments set amount = 9999 where request_id = v_req; get diagnostics n = row_count;
    reset role; insert into prova values ('cliente altera', 'PERMITIDO ' || n);
  exception when others then reset role; insert into prova values ('cliente altera', 'barrado: ' || sqlerrm); end;
  set local role authenticated;
  begin insert into public.payments(request_id, amount, fee, method, status) values (v_req, 1, 0, 'pix', 'liberado');
    reset role; insert into prova values ('cliente insere', 'PERMITIDO');
  exception when others then reset role; insert into prova values ('cliente insere', 'barrado: ' || sqlerrm); end;
  set local role authenticated;
  begin delete from public.payments where request_id = v_req; reset role; insert into prova values ('cliente apaga', 'PERMITIDO');
  exception when others then reset role; insert into prova values ('cliente apaga', 'barrado: ' || sqlerrm); end;
  set local role service_role;
  update public.payments set refund_started_at = now() where request_id = v_req; get diagnostics n = row_count;
  reset role; insert into prova values ('servidor escreve', n::text || ' linha(s)');
end $$;
select * from prova;
