-- Conta do perfil = conta das Conquistas, para todo prestador (tem que dar 0 linhas)
select full_name, jobs_done, public.fixly_servicos_para_trofeu(id) as conquistas
  from public.profiles where role = 'prestador'
   and coalesce(jobs_done, 0) <> public.fixly_servicos_para_trofeu(id);
-- O que cada um ganha
select p.full_name, p.jobs_done, p.is_test, string_agg(t.trofeu_id, ', ' order by t.trofeu_id) as trofeus
  from public.profiles p left join public.trofeus_conquistados t on t.profile_id = p.id
 where p.role = 'prestador' group by 1, 2, 3 order by 2 desc nulls last;
-- O que o perfil público do João passa a receber
select f.* from public.profiles p, public.fixly_trofeus_publicos(p.id) f where p.handle = 'joao.encanador';
-- 10º serviço concluído entrega o troféu na hora: põe o Arthur em 9 e conclui um pedido dele
select set_config('fixly.guard_bypass', 'on', true);
update public.profiles set jobs_done = 9 where handle = 'arthurpintor';
select set_config('fixly.guard_bypass', 'off', true);
update public.service_requests set status = 'concluido' where id = 'b4158d6a-bd17-4cd2-9d77-7dce9855ee67';
select p.jobs_done, t.trofeu_id from public.profiles p left join public.trofeus_conquistados t on t.profile_id = p.id where p.handle = 'arthurpintor';
