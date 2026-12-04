-- Diagnóstico somente leitura. Todas as colunas devem retornar OK.
with f as (
 select p.*,n.nspname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in ('gs_get_professional_schedule','gs_save_working_week','gs_save_time_block','gs_delete_time_block')
), write_access as (
 select c.oid,a.attname from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
 where n.nspname='public' and c.relname in ('working_hours','time_blocks')
)
select
 case when (select count(*)=4 and bool_and(not prosecdef and has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('anon',oid,'EXECUTE') and proconfig @> array['search_path=""']) from f) then 'OK' else 'REVISAR' end as funcoes,
 case when not exists(select 1 from write_access where has_column_privilege('authenticated',oid,attname,'INSERT') or has_column_privilege('authenticated',oid,attname,'UPDATE') or has_table_privilege('authenticated',oid,'DELETE')) then 'OK' else 'REVISAR' end as escrita_direta,
 case when (select count(*)=2 and bool_and(c.relrowsecurity and not has_table_privilege('authenticated',c.oid,'SELECT') and not has_table_privilege('anon',c.oid,'SELECT')) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='gs_private' and c.relname in ('professional_schedule_versions','schedule_events')) then 'OK' else 'REVISAR' end as tabelas_privadas,
 case when (select count(*)=6 and bool_and(tgenabled='O') from pg_trigger where not tgisinternal and (tgrelid='public.working_hours'::regclass and tgname in ('gs_schedule_row_lock','gs_schedule_touch') or tgrelid='public.time_blocks'::regclass and tgname in ('gs_schedule_row_lock','gs_schedule_touch','gs_schedule_block_guard') or tgrelid='public.appointments'::regclass and tgname='gs_schedule_appointment_guard')) then 'OK' else 'REVISAR' end as protecoes;
