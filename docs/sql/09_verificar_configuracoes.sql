-- Somente leitura, após o SQL 8.
select 'organizations.' || column_name as campo,
 case when has_column_privilege('authenticated','public.organizations',column_name,'UPDATE')
 then 'OK' else 'REVISAR' end as resultado
from unnest(array['name','slug','address','contact_phone','timezone']) as column_name
union all
select 'settings.' || column_name,
 case when has_column_privilege('authenticated','public.settings',column_name,'UPDATE')
 then 'OK' else 'REVISAR' end
from unnest(array['specific_queue_enabled','any_available_queue_enabled',
'online_booking_enabled','public_page_enabled','public_queue_enabled',
'buffer_minutes','call_response_minutes','lateness_minutes','cancellation_hours',
'minimum_booking_lead_minutes','maximum_booking_horizon_days']) as column_name;

select tablename,policyname,cmd,roles,qual,with_check
from pg_policies where schemaname='public'
 and tablename in ('organizations','settings') and cmd in ('SELECT','UPDATE','ALL')
order by tablename,policyname;

select conname,pg_get_constraintdef(oid) as regra
from pg_constraint where conrelid='public.settings'::regclass and contype='c'
 and pg_get_constraintdef(oid) like '%call_response_minutes%';
