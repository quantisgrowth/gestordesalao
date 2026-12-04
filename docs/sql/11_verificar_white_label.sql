-- Somente leitura, após executar o SQL 10 inteiro.
-- Uma linha: resultado deve ser OK e verificacoes_com_erro deve ser [].
with expected_tables(name) as (values ('branding_plan_rules'),('organization_branding'),('branding_assets'),('branding_versions'),('branding_events')),
expected_functions(signature,anon_allowed) as (values
 ('public.gs_get_branding(uuid)',false),
 ('public.gs_branding_action(uuid,text,jsonb,bigint,uuid)',false),
 ('public.gs_upload_brand_asset(uuid,text,text)',false),
 ('public.gs_set_brand_access(uuid,boolean,bigint)',false),
 ('public.gs_get_brand_plans()',false),
 ('public.gs_set_brand_plan(text,jsonb,bigint)',false),
 ('public.gs_live_brand(uuid)',false),
 ('public.gs_public_brand(text)',true)
), checks(label,ok) as (
 select 'Tabela protegida: '||e.name,
 coalesce(c.relrowsecurity and not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'),false)
 from expected_tables e left join pg_namespace n on n.nspname='public' left join pg_class c on c.relnamespace=n.oid and c.relname=e.name
 union all
 select 'Função: '||e.signature,coalesce(p.oid is not null and not p.prosecdef
 and has_function_privilege('authenticated',p.oid,'EXECUTE')
 and has_function_privilege('anon',p.oid,'EXECUTE')=e.anon_allowed,false)
 from expected_functions e left join pg_proc p on p.oid=to_regprocedure(e.signature)
 union all
 select 'Helper de imagens não exposto',not has_function_privilege('anon','gs_private.brand_asset_url(uuid,uuid)','EXECUTE')
 and not has_function_privilege('authenticated','gs_private.brand_asset_url(uuid,uuid)','EXECUTE')
)
select case when bool_and(ok) then 'OK' else 'REVISAR' end as resultado,
 count(*) as verificacoes,
 coalesce(jsonb_agg(label) filter(where not ok),'[]'::jsonb) as verificacoes_com_erro,
 (select count(*) from public.branding_plan_rules) as planos_configurados
from checks;
