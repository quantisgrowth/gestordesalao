-- White label: aplicar após a fundação existente. Não repetir SQLs 1 e 2.
-- Mantém gs_private fora dos schemas expostos na Data API.
-- Imagens raster normalizadas são guardadas em registros privados por empresa.
-- Só imagens referenciadas na versão publicada são retornadas ao público.
begin;

create table if not exists public.branding_plan_rules (
 plan_code text primary key references public.plans(code),
 features jsonb not null default '{"identity":false,"theme":false,"page":false,"hide_platform":false,"custom_domain":false}',
 revision bigint not null default 0
);
insert into public.branding_plan_rules(plan_code,features)
select code,case when code='profissional' then '{"identity":true,"theme":true,"page":true,"hide_platform":false,"custom_domain":false}'::jsonb
 else '{"identity":false,"theme":false,"page":false,"hide_platform":false,"custom_domain":false}'::jsonb end from public.plans
on conflict(plan_code) do nothing;

create table if not exists public.organization_branding (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 draft jsonb not null default '{}',revision bigint not null default 0,
 published_version_id uuid,manager_can_edit boolean not null default false
);
create table if not exists public.branding_assets (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id) on delete cascade,
 mime_type text not null check(mime_type in ('image/png','image/jpeg','image/webp')),
 content_bytes bytea not null check(octet_length(content_bytes) between 12 and 262144),
 created_by uuid not null,created_at timestamptz not null default now(),
 unique(organization_id,id)
);
create table if not exists public.branding_versions (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id) on delete cascade,
 version_number bigint not null,config jsonb not null,
 created_by uuid not null,created_at timestamptz not null default now(),
 unique(organization_id,id),unique(organization_id,version_number)
);
create table if not exists public.branding_events (
 id uuid primary key default gen_random_uuid(),organization_id uuid references public.organizations(id) on delete cascade,
 actor_id uuid not null,action text not null,details jsonb not null default '{}',created_at timestamptz not null default now()
);
create index if not exists branding_events_org_date on public.branding_events(organization_id,created_at desc);
do $$begin
 if not exists(select 1 from pg_constraint where conrelid='public.organization_branding'::regclass and conname='branding_published_version_fk') then
  alter table public.organization_branding add constraint branding_published_version_fk
   foreign key(organization_id,published_version_id) references public.branding_versions(organization_id,id);
 end if;
end $$;

alter table public.branding_plan_rules enable row level security;
alter table public.organization_branding enable row level security;
alter table public.branding_assets enable row level security;
alter table public.branding_versions enable row level security;
alter table public.branding_events enable row level security;
revoke all on public.branding_plan_rules,public.organization_branding,public.branding_assets,public.branding_versions,public.branding_events from public,anon,authenticated;

create or replace function gs_private.brand_defaults() returns jsonb language sql immutable set search_path='' as $$
 select '{"display_name":"","description":"","contact_phone":"","website":"","instagram":"","primary_color":"#832332","typography":"editorial","hide_platform":false,"logo_id":null,"logo_dark_id":null,"icon_id":null,"cover_id":null}'::jsonb
$$;
create or replace function gs_private.brand_features(p_org uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select r.features from public.organization_subscriptions s join public.branding_plan_rules r on r.plan_code=s.plan_code where s.organization_id=p_org),'{"identity":false,"theme":false,"page":false,"hide_platform":false,"custom_domain":false}'::jsonb)
$$;
create or replace function gs_private.can_edit_brand(p_org uuid) returns boolean language sql volatile security definer set search_path='' as $$
 select auth.uid() is not null and (gs_private.is_platform_admin() or (
 gs_private.has_org_role(p_org,array['owner','manager']) and coalesce((select manager_can_edit from public.organization_branding where organization_id=p_org),false)))
$$;
create or replace function gs_private.brand_asset_url(p_org uuid,p_id uuid) returns text language sql stable security definer set search_path='' as $$
 select 'data:'||mime_type||';base64,'||replace(encode(content_bytes,'base64'),E'\n','') from public.branding_assets where organization_id=p_org and id=p_id
$$;
create or replace function gs_private.brand_resolve_assets(p_org uuid,p_config jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb:=gs_private.brand_defaults()||coalesce(p_config,'{}'::jsonb);k text;
begin
 foreach k in array array['logo','logo_dark','icon','cover'] loop
  result:=result||jsonb_build_object(k||'_data',gs_private.brand_asset_url(p_org,nullif(result->>(k||'_id'),'')::uuid));
 end loop;
 return result;
end $$;
create or replace function gs_private.brand_effective(p_org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg jsonb;f jsonb:=gs_private.brand_features(p_org);org public.organizations%rowtype;d jsonb:=gs_private.brand_defaults();
begin
 select * into org from public.organizations where id=p_org and status in ('active','trial');
 if not found then return null;end if;
 select v.config into cfg from public.organization_branding b join public.branding_versions v on v.id=b.published_version_id and v.organization_id=b.organization_id where b.organization_id=p_org;
 cfg:=d||coalesce(cfg,'{}'::jsonb);
 if not coalesce((f->>'identity')::boolean,false) then
  cfg:=cfg||jsonb_build_object('display_name','','logo_id',null,'logo_dark_id',null,'icon_id',null);
 end if;
 if not coalesce((f->>'theme')::boolean,false) then cfg:=cfg||jsonb_build_object('primary_color',d->'primary_color','typography',d->'typography');end if;
 if not coalesce((f->>'page')::boolean,false) then cfg:=cfg||jsonb_build_object('description','','contact_phone','','website','','instagram','','cover_id',null);end if;
 if not coalesce((f->>'hide_platform')::boolean,false) then cfg:=cfg||jsonb_build_object('hide_platform',false);end if;
 return gs_private.brand_resolve_assets(p_org,cfg)||jsonb_build_object('organization_id',org.id,'slug',org.slug,'company_name',org.name);
end $$;

create or replace function gs_private.brand_validate(p_org uuid,p_config jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d jsonb:=gs_private.brand_defaults();c jsonb;k text;rgb float8[];lum float8;v float8;i int;
begin
 if p_config is null or jsonb_typeof(p_config)<>'object' or octet_length(p_config::text)>12000 then raise exception using errcode='22023',message='Configuração de marca inválida.';end if;
 for k in select jsonb_object_keys(p_config) loop
  if not d ? k then raise exception using errcode='22023',message='Campo de marca não permitido.';end if;
 end loop;
 c:=d||p_config;
 foreach k in array array['display_name','description','contact_phone','website','instagram','primary_color','typography'] loop
  if jsonb_typeof(c->k)<>'string' then raise exception using errcode='22023',message='Formato de marca inválido.';end if;
  c:=jsonb_set(c,array[k],to_jsonb(btrim(c->>k)));
 end loop;
 if length(c->>'display_name')>120 or length(c->>'description')>1000 or length(c->>'contact_phone')>30 or length(c->>'website')>500 or length(c->>'instagram')>500
 or jsonb_typeof(c->'hide_platform')<>'boolean' or c->>'typography' not in ('editorial','system') or c->>'primary_color' !~ '^#[0-9a-fA-F]{6}$' then
  raise exception using errcode='22023',message='Confira os campos de marca.';
 end if;
 foreach k in array array['website','instagram'] loop
  if c->>k<>'' and c->>k !~ '^https://[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?([/:?#][^[:space:]<>]*)?$' then
   raise exception using errcode='22023',message='Use links HTTPS válidos.';
  end if;
 end loop;
 rgb:=array[]::float8[];
 for i in 0..2 loop
  v:=get_byte(decode(substr(c->>'primary_color',2),'hex'),i)::float8/255;
  rgb:=array_append(rgb,case when v<=0.04045 then v/12.92 else power((v+0.055)/1.055,2.4) end);
 end loop;
 lum:=rgb[1]*0.2126+rgb[2]*0.7152+rgb[3]*0.0722;
 -- 0.95697 é a luminância aproximada do card #FDFAF2; margem conservadora para contraste 4.5:1.
 if (0.956+0.05)/(lum+0.05)<4.5 then raise exception using errcode='22023',message='Escolha uma cor principal mais escura para garantir legibilidade.';end if;
 foreach k in array array['logo_id','logo_dark_id','icon_id','cover_id'] loop
  if c->k<>'null'::jsonb then
   if jsonb_typeof(c->k)<>'string' or not exists(select 1 from public.branding_assets where organization_id=p_org and id=(c->>k)::uuid) then
    raise exception using errcode='22023',message='Imagem não pertence a esta empresa.';
   end if;
  end if;
 end loop;
 return c;
exception when invalid_text_representation then raise exception using errcode='22023',message='Identificador de imagem inválido.';
end $$;

create or replace function gs_private.get_branding(p_org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare b public.organization_branding%rowtype;result jsonb;
begin
 if auth.uid() is null or not (gs_private.is_platform_admin() or gs_private.has_org_role(p_org,array['owner','manager'])) then raise exception using errcode='42501',message='Sem acesso à personalização desta empresa.';end if;
 if not exists(select 1 from public.organizations where id=p_org) then raise exception using errcode='22023',message='Empresa indisponível.';end if;
 select * into b from public.organization_branding where organization_id=p_org;
 result:=jsonb_build_object('revision',coalesce(b.revision,0),'manager_can_edit',coalesce(b.manager_can_edit,false),
 'can_edit',gs_private.can_edit_brand(p_org),'features',gs_private.brand_features(p_org),
 'draft',gs_private.brand_resolve_assets(p_org,b.draft),'published_version_id',b.published_version_id,
 'published',gs_private.brand_effective(p_org),
 'versions',coalesce((select jsonb_agg(x order by x.version_number desc) from (select v.id,v.version_number,v.created_at,coalesce(p.display_name,'Usuário') as author from public.branding_versions v left join public.profiles p on p.user_id=v.created_by where v.organization_id=p_org order by v.version_number desc limit 20) x),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(x order by x.created_at desc) from (select e.action,e.created_at,e.details,coalesce(p.display_name,'Usuário') as author from public.branding_events e left join public.profiles p on p.user_id=e.actor_id where e.organization_id=p_org order by e.created_at desc limit 20) x),'[]'::jsonb));
 return result;
end $$;

create or replace function gs_private.branding_action(p_org uuid,p_action text,p_payload jsonb,p_expected_revision bigint,p_version_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.organization_branding%rowtype;cfg jsonb;old jsonb;f jsonb;v_id uuid;v_number bigint;k text;admin boolean:=gs_private.is_platform_admin();
begin
 if not gs_private.can_edit_brand(p_org) then raise exception using errcode='42501',message='Personalização não liberada para esta conta.';end if;
 if p_action is null or p_action not in ('save_draft','publish','restore_default','restore_version') then raise exception using errcode='22023',message='Ação de marca inválida.';end if;
 -- Mesmo lock para todas as mutações da empresa, inclusive permissões e uploads.
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,19));
 if not gs_private.can_edit_brand(p_org) then raise exception using errcode='42501',message='Personalização não liberada.';end if;
 insert into public.organization_branding(organization_id) values(p_org) on conflict do nothing;
 select * into b from public.organization_branding where organization_id=p_org for update;
 if p_expected_revision is null or b.revision<>p_expected_revision then raise exception using errcode='40001',message='A marca foi alterada em outra sessão. Atualize antes de salvar.';end if;
 old:=gs_private.brand_defaults()||b.draft;f:=gs_private.brand_features(p_org);
 if p_action='restore_version' then
  select config into cfg from public.branding_versions where id=p_version_id and organization_id=p_org;
  if not found then raise exception using errcode='22023',message='Versão indisponível para esta empresa.';end if;
 elsif p_action='restore_default' then cfg:=gs_private.brand_defaults();
 elsif p_action='publish' then cfg:=old;
 else cfg:=gs_private.brand_validate(p_org,p_payload);end if;
 cfg:=gs_private.brand_validate(p_org,cfg);
 if not admin and p_action<>'restore_default' then
  foreach k in array array['display_name','logo_id','logo_dark_id','icon_id','primary_color','typography','description','contact_phone','website','instagram','cover_id','hide_platform'] loop
   if cfg->k is distinct from old->k and not coalesce((f->>(case when k in ('display_name','logo_id','logo_dark_id','icon_id') then 'identity' when k in ('primary_color','typography') then 'theme' when k='hide_platform' then 'hide_platform' else 'page' end))::boolean,false) then
    raise exception using errcode='42501',message='Este recurso não está liberado no plano da empresa.';
   end if;
  end loop;
 end if;
 update public.organization_branding set draft=cfg,revision=revision+1 where organization_id=p_org;
 if p_action in ('publish','restore_default') then
  select coalesce(max(version_number),0)+1 into v_number from public.branding_versions where organization_id=p_org;
  insert into public.branding_versions(organization_id,version_number,config,created_by) values(p_org,v_number,cfg,auth.uid()) returning id into v_id;
  update public.organization_branding set published_version_id=v_id where organization_id=p_org;
 end if;
 insert into public.branding_events(organization_id,actor_id,action,details) values(p_org,auth.uid(),p_action,jsonb_build_object('source_version_id',p_version_id,'published_version_id',v_id));
 return gs_private.get_branding(p_org);
end $$;

create or replace function gs_private.upload_brand_asset(p_org uuid,p_mime text,p_base64 text) returns jsonb language plpgsql security definer set search_path='' as $$
declare data bytea;v_id uuid;f jsonb;
begin
 if not gs_private.can_edit_brand(p_org) then raise exception using errcode='42501',message='Sem permissão para imagens desta empresa.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,19));
 if not gs_private.can_edit_brand(p_org) then raise exception using errcode='42501',message='Sem permissão para imagens desta empresa.';end if;
 f:=gs_private.brand_features(p_org);
 if not gs_private.is_platform_admin() and not (coalesce((f->>'identity')::boolean,false) or coalesce((f->>'page')::boolean,false)) then raise exception using errcode='42501',message='Imagens não liberadas neste plano.';end if;
 if p_mime is null or p_mime not in ('image/png','image/jpeg','image/webp') or p_base64 is null or length(p_base64)>350000 then raise exception using errcode='22023',message='Envie PNG, JPEG ou WebP de até 256 KB.';end if;
 data:=decode(p_base64,'base64');
 if octet_length(data) not between 12 and 262144 or not (
 (p_mime='image/png' and encode(substring(data from 1 for 8),'hex')='89504e470d0a1a0a') or
 (p_mime='image/jpeg' and encode(substring(data from 1 for 3),'hex')='ffd8ff') or
 (p_mime='image/webp' and convert_from(substring(data from 1 for 4),'SQL_ASCII')='RIFF' and convert_from(substring(data from 9 for 4),'SQL_ASCII')='WEBP')) then
 raise exception using errcode='22023',message='Conteúdo de imagem inválido.';end if;
 if (select count(*) from public.branding_assets where organization_id=p_org)>=500 then raise exception using errcode='22023',message='Limite de imagens atingido. Solicite revisão ao administrador.';end if;
 insert into public.branding_assets(organization_id,mime_type,content_bytes,created_by) values(p_org,p_mime,data,auth.uid()) returning id into v_id;
 insert into public.branding_events(organization_id,actor_id,action,details) values(p_org,auth.uid(),'upload_asset',jsonb_build_object('asset_id',v_id));
 return jsonb_build_object('asset_id',v_id,'data_url',gs_private.brand_asset_url(p_org,v_id));
exception when invalid_parameter_value then raise exception using errcode='22023',message='Imagem inválida.';
end $$;

create or replace function gs_private.set_brand_access(p_org uuid,p_allowed boolean,p_expected_revision bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.organization_branding%rowtype;
begin
 if auth.uid() is null or not gs_private.is_platform_admin() then raise exception using errcode='42501',message='Acesso exclusivo do ADMIN.';end if;
 if p_allowed is null then raise exception using errcode='22023',message='Informe a permissão.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,19));
 insert into public.organization_branding(organization_id) values(p_org) on conflict do nothing;
 select * into b from public.organization_branding where organization_id=p_org for update;
 if p_expected_revision is null or b.revision<>p_expected_revision then raise exception using errcode='40001',message='Configuração alterada. Atualize a página.';end if;
 update public.organization_branding set manager_can_edit=p_allowed,revision=revision+1 where organization_id=p_org;
 insert into public.branding_events(organization_id,actor_id,action,details) values(p_org,auth.uid(),'set_access',jsonb_build_object('manager_can_edit',p_allowed));
 return gs_private.get_branding(p_org);
end $$;
create or replace function gs_private.get_brand_plans() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not gs_private.is_platform_admin() then raise exception using errcode='42501',message='Acesso exclusivo do ADMIN.';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('plan_code',p.code,'features',coalesce(r.features,'{"identity":false,"theme":false,"page":false,"hide_platform":false,"custom_domain":false}'::jsonb),'revision',coalesce(r.revision,0)) order by p.code) from public.plans p left join public.branding_plan_rules r on r.plan_code=p.code),'[]'::jsonb);
end $$;
create or replace function gs_private.set_brand_plan(p_code text,p_features jsonb,p_expected_revision bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare k text;r bigint;
begin
 if auth.uid() is null or not gs_private.is_platform_admin() then raise exception using errcode='42501',message='Acesso exclusivo do ADMIN.';end if;
 if p_features is null or jsonb_typeof(p_features)<>'object' or (select count(*) from jsonb_object_keys(p_features))<>5 then raise exception using errcode='22023',message='Recursos do plano inválidos.';end if;
 foreach k in array array['identity','theme','page','hide_platform','custom_domain'] loop
  if not p_features ? k or jsonb_typeof(p_features->k)<>'boolean' then raise exception using errcode='22023',message='Recursos do plano inválidos.';end if;
 end loop;
 insert into public.branding_plan_rules(plan_code) values(p_code) on conflict do nothing;
 select revision into r from public.branding_plan_rules where plan_code=p_code for update;
 if p_expected_revision is null or r<>p_expected_revision then raise exception using errcode='40001',message='Plano alterado. Atualize antes de salvar.';end if;
 update public.branding_plan_rules set features=p_features,revision=revision+1 where plan_code=p_code;
 insert into public.branding_events(actor_id,action,details) values(auth.uid(),'set_plan_features',jsonb_build_object('plan_code',p_code,'features',p_features));
 return gs_private.get_brand_plans();
end $$;
create or replace function gs_private.live_brand(p_org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not (gs_private.is_platform_admin() or gs_private.is_member(p_org)) then raise exception using errcode='42501',message='Sem acesso a esta empresa.';end if;
 return gs_private.brand_effective(p_org);
end $$;
create or replace function gs_private.public_brand(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select gs_private.brand_effective(id) from public.organizations where slug=p_slug and status in ('active','trial')
$$;

create or replace function public.gs_get_branding(p_organization_id uuid) returns jsonb language sql security invoker set search_path='' as $$select gs_private.get_branding(p_organization_id)$$;
create or replace function public.gs_branding_action(p_organization_id uuid,p_action text,p_payload jsonb,p_expected_revision bigint,p_version_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$select gs_private.branding_action(p_organization_id,p_action,p_payload,p_expected_revision,p_version_id)$$;
create or replace function public.gs_upload_brand_asset(p_organization_id uuid,p_mime text,p_base64 text) returns jsonb language sql security invoker set search_path='' as $$select gs_private.upload_brand_asset(p_organization_id,p_mime,p_base64)$$;
create or replace function public.gs_set_brand_access(p_organization_id uuid,p_allowed boolean,p_expected_revision bigint) returns jsonb language sql security invoker set search_path='' as $$select gs_private.set_brand_access(p_organization_id,p_allowed,p_expected_revision)$$;
create or replace function public.gs_get_brand_plans() returns jsonb language sql security invoker set search_path='' as $$select gs_private.get_brand_plans()$$;
create or replace function public.gs_set_brand_plan(p_code text,p_features jsonb,p_expected_revision bigint) returns jsonb language sql security invoker set search_path='' as $$select gs_private.set_brand_plan(p_code,p_features,p_expected_revision)$$;
create or replace function public.gs_live_brand(p_organization_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$select gs_private.live_brand(p_organization_id)$$;
create or replace function public.gs_public_brand(p_slug text) returns jsonb language sql stable security invoker set search_path='' as $$select gs_private.public_brand(p_slug)$$;

-- Remover EXECUTE público das funções desta entrega, incluindo helpers internos.
do $$declare f record;begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='gs_private' and p.proname in ('brand_defaults','brand_features','can_edit_brand','brand_asset_url','brand_resolve_assets','brand_effective','brand_validate','get_branding','branding_action','upload_brand_asset','set_brand_access','get_brand_plans','set_brand_plan','live_brand','public_brand'))
 or (n.nspname='public' and p.proname in ('gs_get_branding','gs_branding_action','gs_upload_brand_asset','gs_set_brand_access','gs_get_brand_plans','gs_set_brand_plan','gs_live_brand','gs_public_brand')) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end $$;
grant usage on schema gs_private to anon,authenticated;
grant execute on function gs_private.get_branding(uuid),gs_private.branding_action(uuid,text,jsonb,bigint,uuid),gs_private.upload_brand_asset(uuid,text,text),gs_private.set_brand_access(uuid,boolean,bigint),gs_private.get_brand_plans(),gs_private.set_brand_plan(text,jsonb,bigint),gs_private.live_brand(uuid) to authenticated;
grant execute on function public.gs_get_branding(uuid),public.gs_branding_action(uuid,text,jsonb,bigint,uuid),public.gs_upload_brand_asset(uuid,text,text),public.gs_set_brand_access(uuid,boolean,bigint),public.gs_get_brand_plans(),public.gs_set_brand_plan(text,jsonb,bigint),public.gs_live_brand(uuid) to authenticated;
grant execute on function gs_private.public_brand(text),public.gs_public_brand(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
