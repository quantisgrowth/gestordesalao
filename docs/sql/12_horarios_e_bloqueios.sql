-- Horários e bloqueios por profissional. Aplicar após os SQLs de fundação.
-- Não altera nem cancela reservas existentes. gs_private deve permanecer fora da Data API.
begin;
do $$declare missing text;begin
 select string_agg(t.table_name||'.'||t.column_name,', ') into missing from (values
 ('organizations','timezone'),('professionals','id'),('professionals','organization_id'),('professionals','active'),('settings','organization_id'),('settings','buffer_minutes'),('profiles','user_id'),('profiles','display_name'),
 ('working_hours','id'),('working_hours','organization_id'),('working_hours','professional_id'),('working_hours','weekday'),('working_hours','start_time'),('working_hours','end_time'),
 ('time_blocks','id'),('time_blocks','organization_id'),('time_blocks','professional_id'),('time_blocks','start_at'),('time_blocks','end_at'),('time_blocks','reason'),
 ('appointments','id'),('appointments','organization_id'),('appointments','professional_id'),('appointments','start_at'),('appointments','end_at'),('appointments','status'),
 ('queue_entries','organization_id'),('queue_entries','assigned_professional_id'),('queue_entries','status')) t(table_name,column_name)
 where not exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=t.table_name and c.column_name=t.column_name);
 if missing is not null then raise exception 'Estrutura diferente da fundação esperada. Revise antes de instalar: %',missing;end if;
 if not exists(select 1 from pg_class where oid='public.working_hours'::regclass and relrowsecurity)
 or not exists(select 1 from pg_class where oid='public.time_blocks'::regclass and relrowsecurity) then raise exception 'RLS ausente nas tabelas de horários.';end if;
end $$;
-- A fundação pode limitar cada profissional a um intervalo por dia.
-- Remove somente UNIQUE exatamente sobre profissional/dia (com ou sem empresa),
-- preservando os registros, as demais regras e a chave primária.
do $$declare constraint_row record;begin
 for constraint_row in
  select c.conname from pg_constraint c
  where c.conrelid='public.working_hours'::regclass and c.contype='u'
  and (select array_agg(a.attname::text order by a.attname) from unnest(c.conkey) k(attnum) join pg_attribute a on a.attrelid=c.conrelid and a.attnum=k.attnum)
   in (array['organization_id','professional_id','weekday']::text[],array['professional_id','weekday']::text[])
 loop execute format('alter table public.working_hours drop constraint %I',constraint_row.conname);end loop;
end $$;
create table if not exists gs_private.professional_schedule_versions (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 professional_id uuid not null references public.professionals(id) on delete cascade,
 revision bigint not null default 0,primary key(organization_id,professional_id)
);
create table if not exists gs_private.schedule_events (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id) on delete cascade,
 professional_id uuid,actor_id uuid,action text not null,before_state jsonb,after_state jsonb,created_at timestamptz not null default now()
);
alter table gs_private.professional_schedule_versions enable row level security;
alter table gs_private.schedule_events enable row level security;
revoke all on gs_private.professional_schedule_versions,gs_private.schedule_events from public,anon,authenticated;
create index if not exists schedule_events_org_pro_date on gs_private.schedule_events(organization_id,professional_id,created_at desc);
create index if not exists schedule_blocks_org_pro_dates on public.time_blocks(organization_id,professional_id,start_at,end_at);

-- Remove também grants de coluna da instalação anterior. SELECT/RLS permanecem como estão.
revoke insert,update,delete on public.working_hours,public.time_blocks from public,anon,authenticated;
do $$declare t text;c text;begin
 foreach t in array array['working_hours','time_blocks'] loop
  for c in select column_name from information_schema.columns where table_schema='public' and table_name=t loop
   execute format('revoke insert(%I),update(%I) on public.%I from public,anon,authenticated',c,c,t);
  end loop;
 end loop;
end $$;

create or replace function gs_private.schedule_lock(p_org uuid) returns void language sql volatile set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended(p_org::text,23))
$$;
create or replace function gs_private.schedule_contains(p_org uuid,p_pro uuid,p_start timestamptz,p_end timestamptz,p_week jsonb default null) returns boolean language plpgsql stable security definer set search_path='' as $$
declare tz text;ls timestamp;le timestamp;buffer int;
begin
 select o.timezone,coalesce(s.buffer_minutes,0) into tz,buffer from public.organizations o left join public.settings s on s.organization_id=o.id where o.id=p_org;
 if tz is null or p_start is null or p_end is null or p_end<=p_start then return false;end if;
 ls:=p_start at time zone tz;le:=(p_end+make_interval(mins=>buffer)) at time zone tz;
 if p_week is null then
  return exists(select 1 from public.working_hours w where w.organization_id=p_org and w.professional_id=p_pro
   and w.weekday=extract(dow from ls)::int and ls>=ls::date+w.start_time and le<=ls::date+w.end_time);
 end if;
 return exists(select 1 from jsonb_to_recordset(p_week) as w(weekday int,start_time time,end_time time)
  where w.weekday=extract(dow from ls)::int and ls>=ls::date+w.start_time and le<=ls::date+w.end_time);
end $$;

-- Converte a hora informada no fuso da empresa, sem usar o fuso do computador.
-- Rejeita horários inexistentes ou ambíguos nas transições de horário de verão.
create or replace function gs_private.schedule_local_instant(p_value text,p_tz text) returns timestamptz language plpgsql stable set search_path='' as $$
declare wall timestamp;instant timestamptz;
begin
 if p_value is null or p_value !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$' then raise exception using errcode='22023',message='Informe data e hora locais válidas.';end if;
 wall:=p_value::timestamp;instant:=wall at time zone p_tz;
 if instant at time zone p_tz<>wall then raise exception using errcode='22023',message='Este horário não existe no fuso do estabelecimento. Escolha outro horário.';end if;
 if exists(select 1 from generate_series(-180,180) as x(minute) where minute<>0 and (instant+make_interval(mins=>minute)) at time zone p_tz=wall) then
  raise exception using errcode='22023',message='Este horário é ambíguo no fuso do estabelecimento. Escolha um horário fora da transição.';
 end if;
 return instant;
exception when invalid_datetime_format or datetime_field_overflow or invalid_parameter_value then
 raise exception using errcode='22023',message='Confira a data, a hora e o fuso do estabelecimento.';
end $$;

create or replace function gs_private.schedule_touch() returns trigger language plpgsql security definer set search_path='' as $$
declare row_data jsonb;org uuid;pro uuid;
begin
 row_data:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 org:=(row_data->>'organization_id')::uuid;pro:=(row_data->>'professional_id')::uuid;
 if not exists(select 1 from public.organizations where id=org) then return null;end if;
 perform gs_private.schedule_lock(org);
 insert into gs_private.professional_schedule_versions(organization_id,professional_id,revision)
 select org,p.id,1 from public.professionals p where p.organization_id=org and (pro is null or p.id=pro)
 on conflict(organization_id,professional_id) do update set revision=gs_private.professional_schedule_versions.revision+1;
 insert into gs_private.schedule_events(organization_id,professional_id,actor_id,action,before_state,after_state)
 values(org,pro,auth.uid(),lower(tg_table_name||'_'||tg_op),case when tg_op<>'INSERT' then to_jsonb(old) end,case when tg_op<>'DELETE' then to_jsonb(new) end);
 return null;
end $$;
create or replace function gs_private.schedule_row_lock() returns trigger language plpgsql security definer set search_path='' as $$
declare org uuid;
begin
 org:=case when tg_op='DELETE' then old.organization_id else new.organization_id end;
 if tg_op='UPDATE' and (new.organization_id is distinct from old.organization_id or new.professional_id is distinct from old.professional_id) then
  raise exception using errcode='22023',message='Empresa e profissional do registro não podem ser trocados.';
 end if;
 perform gs_private.schedule_lock(org);
 if tg_op='DELETE' then return old;end if;return new;
end $$;

create or replace function gs_private.schedule_block_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare buffer int;
begin
 perform gs_private.schedule_lock(new.organization_id);
 if new.start_at is null or new.end_at is null or new.end_at<=new.start_at then raise exception using errcode='22023',message='O término do bloqueio deve ser depois do início.';end if;
 if new.professional_id is not null and not exists(select 1 from public.professionals where organization_id=new.organization_id and id=new.professional_id) then raise exception using errcode='22023',message='Profissional inválido para esta empresa.';end if;
 select coalesce(buffer_minutes,0) into buffer from public.settings where organization_id=new.organization_id;buffer:=coalesce(buffer,0);
 if exists(select 1 from public.appointments a where a.organization_id=new.organization_id
  and (new.professional_id is null or a.professional_id=new.professional_id) and a.status in ('confirmed','checked_in','in_service')
  and a.start_at<new.end_at and a.end_at+make_interval(mins=>buffer)>new.start_at) then
  raise exception using errcode='P0001',message='O bloqueio conflita com agendamentos ativos ou com o intervalo entre atendimentos. Remarque ou cancele os agendamentos pelo fluxo apropriado antes de bloquear.';
 end if;
 if exists(select 1 from public.time_blocks b where b.organization_id=new.organization_id and b.id<>new.id
  and (b.professional_id is null or new.professional_id is null or b.professional_id=new.professional_id)
  and b.start_at<new.end_at and b.end_at>new.start_at) then raise exception using errcode='P0001',message='Já existe um bloqueio neste período para o profissional ou para todo o estabelecimento.';end if;
 if new.start_at<=now() and new.end_at>now() and exists(select 1 from public.queue_entries q where q.organization_id=new.organization_id
  and q.status in ('called','in_service') and q.assigned_professional_id is not null and (new.professional_id is null or q.assigned_professional_id=new.professional_id)) then
  raise exception using errcode='P0001',message='Há uma chamada ou atendimento de fila em andamento. Conclua essa operação antes de bloquear o período atual.';
 end if;
 return new;
end $$;

-- Guard compartilhado para futuras gravações de agenda: horário, intervalos e bloqueios.
-- Reservas legadas sem alteração de horário não são reescritas nem canceladas.
create or replace function gs_private.schedule_appointment_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare buffer int;
begin
 perform gs_private.schedule_lock(new.organization_id);
 if tg_op='UPDATE' and new.organization_id is distinct from old.organization_id then raise exception using errcode='22023',message='A empresa da reserva não pode ser trocada.';end if;
 if new.status not in ('confirmed','checked_in','in_service') then return new;end if;
 if tg_op='UPDATE' and old.status in ('confirmed','checked_in','in_service') and old.professional_id=new.professional_id and old.start_at=new.start_at and old.end_at=new.end_at then return new;end if;
 if not exists(select 1 from public.professionals where id=new.professional_id and organization_id=new.organization_id and active) then raise exception using errcode='22023',message='Profissional indisponível para agendar.';end if;
 if not gs_private.schedule_contains(new.organization_id,new.professional_id,new.start_at,new.end_at) then raise exception using errcode='P0001',message='O atendimento e seu intervalo precisam caber em um único período de expediente.';end if;
 select coalesce(buffer_minutes,0) into buffer from public.settings where organization_id=new.organization_id;buffer:=coalesce(buffer,0);
 if exists(select 1 from public.time_blocks b where b.organization_id=new.organization_id and (b.professional_id is null or b.professional_id=new.professional_id)
  and b.start_at<new.end_at+make_interval(mins=>buffer) and b.end_at>new.start_at) then raise exception using errcode='P0001',message='Este horário está bloqueado.';end if;
 if exists(select 1 from public.appointments a where a.organization_id=new.organization_id and a.professional_id=new.professional_id and a.id<>new.id
  and a.status in ('confirmed','checked_in','in_service') and a.start_at<new.end_at+make_interval(mins=>buffer) and a.end_at+make_interval(mins=>buffer)>new.start_at) then raise exception using errcode='P0001',message='O horário conflita com outra reserva ou com seu intervalo.';end if;
 return new;
end $$;

drop trigger if exists gs_schedule_row_lock on public.working_hours;
create trigger gs_schedule_row_lock before insert or update or delete on public.working_hours for each row execute function gs_private.schedule_row_lock();
drop trigger if exists gs_schedule_touch on public.working_hours;
create trigger gs_schedule_touch after insert or update or delete on public.working_hours for each row execute function gs_private.schedule_touch();
drop trigger if exists gs_schedule_row_lock on public.time_blocks;
create trigger gs_schedule_row_lock before insert or update or delete on public.time_blocks for each row execute function gs_private.schedule_row_lock();
drop trigger if exists gs_schedule_block_guard on public.time_blocks;
create trigger gs_schedule_block_guard before insert or update on public.time_blocks for each row execute function gs_private.schedule_block_guard();
drop trigger if exists gs_schedule_touch on public.time_blocks;
create trigger gs_schedule_touch after insert or update or delete on public.time_blocks for each row execute function gs_private.schedule_touch();
drop trigger if exists gs_schedule_appointment_guard on public.appointments;
create trigger gs_schedule_appointment_guard before insert or update on public.appointments for each row execute function gs_private.schedule_appointment_guard();

create or replace function gs_private.get_professional_schedule(p_org uuid,p_pro uuid,p_from date default null,p_to date default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare tz text;first_day date;last_day date;range_start timestamptz;range_end timestamptz;
begin
 if auth.uid() is null or not gs_private.has_org_role(p_org,array['owner','manager','receptionist','professional']) then raise exception using errcode='42501',message='Sem acesso aos horários desta empresa.';end if;
 if not exists(select 1 from public.professionals where id=p_pro and organization_id=p_org) then raise exception using errcode='42501',message='Profissional indisponível nesta empresa.';end if;
 select timezone into tz from public.organizations where id=p_org;
 first_day:=coalesce(p_from,(now() at time zone tz)::date);last_day:=coalesce(p_to,first_day+90);
 if last_day<first_day or last_day-first_day>366 then raise exception using errcode='22023',message='Selecione um período de até 366 dias.';end if;
 range_start:=first_day::timestamp at time zone tz;range_end:=(last_day+1)::timestamp at time zone tz;
 return jsonb_build_object('revision',coalesce((select revision from gs_private.professional_schedule_versions where organization_id=p_org and professional_id=p_pro),0),'timezone',tz,
 'intervals',coalesce((select jsonb_agg(jsonb_build_object('weekday',weekday,'start_time',start_time,'end_time',end_time) order by weekday,start_time) from public.working_hours where organization_id=p_org and professional_id=p_pro),'[]'::jsonb),
 'blocks',coalesce((select jsonb_agg(x order by x.start_at) from (select id,professional_id,start_at,end_at,reason from public.time_blocks where organization_id=p_org and (professional_id=p_pro or professional_id is null) and start_at<range_end and end_at>range_start order by start_at,id limit 200) x),'[]'::jsonb),
 'blocks_total',(select count(*) from public.time_blocks where organization_id=p_org and (professional_id=p_pro or professional_id is null) and start_at<range_end and end_at>range_start),
 'events',case when gs_private.has_org_role(p_org,array['owner','manager']) then coalesce((select jsonb_agg(x order by x.created_at desc) from (select e.action,e.created_at,coalesce(p.display_name,'Sistema') as author from gs_private.schedule_events e left join public.profiles p on p.user_id=e.actor_id where e.organization_id=p_org and (e.professional_id=p_pro or e.professional_id is null) order by e.created_at desc limit 20) x),'[]'::jsonb) else '[]'::jsonb end);
end $$;

create or replace function gs_private.save_working_week(p_org uuid,p_pro uuid,p_intervals jsonb,p_expected_revision bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare item jsonb;week jsonb:='[]'::jsonb;st time;en time;wd int;current_revision bigint;tz text;conflicts int;wall timestamp;
begin
 if auth.uid() is null or not gs_private.has_org_role(p_org,array['owner','manager']) then raise exception using errcode='42501',message='Somente proprietário e gestor podem editar os horários.';end if;
 perform gs_private.schedule_lock(p_org);
 if not exists(select 1 from public.professionals where id=p_pro and organization_id=p_org and active) then raise exception using errcode='22023',message='Selecione um profissional ativo desta empresa.';end if;
 select coalesce((select revision from gs_private.professional_schedule_versions where organization_id=p_org and professional_id=p_pro),0) into current_revision;
 if p_expected_revision is null or current_revision<>p_expected_revision then raise exception using errcode='40001',message='Os horários foram alterados. Atualize antes de salvar.';end if;
 if p_intervals is null or jsonb_typeof(p_intervals)<>'array' or jsonb_array_length(p_intervals)>56 then raise exception using errcode='22023',message='Informe até 56 intervalos semanais.';end if;
 for item in select value from jsonb_array_elements(p_intervals) loop
  if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'weekday') is distinct from 'number' or (item->>'weekday') !~ '^[0-6]$'
  or jsonb_typeof(item->'start_time') is distinct from 'string' or jsonb_typeof(item->'end_time') is distinct from 'string'
  or item->>'start_time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
  or item->>'end_time' !~ '^(([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?|24:00(:00)?)$' then raise exception using errcode='22023',message='Informe dias de 0 a 6 e horários no formato HH:MM.';end if;
  wd:=(item->>'weekday')::int;st:=(item->>'start_time')::time;en:=(item->>'end_time')::time;
  if en<=st then raise exception using errcode='22023',message='O fim deve ser depois do início, no mesmo dia. Divida turnos noturnos entre dois dias.';end if;
  week:=week||jsonb_build_array(jsonb_build_object('weekday',wd,'start_time',st,'end_time',en));
 end loop;
 if exists(select 1 from jsonb_array_elements(week) with ordinality a(v,i) join jsonb_array_elements(week) with ordinality b(v,i) on a.i<b.i
  where a.v->>'weekday'=b.v->>'weekday' and (a.v->>'start_time')::time<(b.v->>'end_time')::time and (b.v->>'start_time')::time<(a.v->>'end_time')::time) then raise exception using errcode='22023',message='Há intervalos sobrepostos no mesmo dia.';end if;
 select timezone into tz from public.organizations where id=p_org;
 select count(*) into conflicts from public.appointments a where a.organization_id=p_org and a.professional_id=p_pro
  and a.status in ('confirmed','checked_in','in_service') and a.end_at>=now() and not gs_private.schedule_contains(p_org,p_pro,a.start_at,a.end_at,week);
 if conflicts>0 then raise exception using errcode='P0001',message=format('A alteração deixaria %s agendamento(s) ativo(s) fora do expediente. Ajuste os horários ou trate as reservas antes de salvar.',conflicts);end if;
 wall:=now() at time zone tz;
 if exists(select 1 from public.queue_entries where organization_id=p_org and assigned_professional_id=p_pro and status in ('called','in_service'))
 and not exists(select 1 from jsonb_to_recordset(week) as w(weekday int,start_time time,end_time time) where w.weekday=extract(dow from wall)::int and wall>=wall::date+w.start_time and wall<wall::date+w.end_time) then
  raise exception using errcode='P0001',message='A alteração retiraria o expediente durante uma chamada ou atendimento de fila em andamento.';
 end if;
 delete from public.working_hours w where w.organization_id=p_org and w.professional_id=p_pro and not exists(select 1 from jsonb_to_recordset(week) as x(weekday int,start_time time,end_time time) where x.weekday=w.weekday and x.start_time=w.start_time and x.end_time=w.end_time);
 insert into public.working_hours(id,organization_id,professional_id,weekday,start_time,end_time)
 select gen_random_uuid(),p_org,p_pro,x.weekday,x.start_time,x.end_time from jsonb_to_recordset(week) as x(weekday int,start_time time,end_time time)
 where not exists(select 1 from public.working_hours w where w.organization_id=p_org and w.professional_id=p_pro and w.weekday=x.weekday and w.start_time=x.start_time and w.end_time=x.end_time);
 return coalesce((select revision from gs_private.professional_schedule_versions where organization_id=p_org and professional_id=p_pro),0);
end $$;

create or replace function gs_private.save_time_block(p_org uuid,p_pro uuid,p_id uuid,p_start_local text,p_end_local text,p_reason text,p_expected_revision bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare tz text;st timestamptz;en timestamptz;r bigint;
begin
 if auth.uid() is null or not gs_private.has_org_role(p_org,array['owner','manager']) then raise exception using errcode='42501',message='Somente proprietário e gestor podem editar bloqueios.';end if;
 perform gs_private.schedule_lock(p_org);
 if not exists(select 1 from public.professionals where id=p_pro and organization_id=p_org and active) then raise exception using errcode='22023',message='Profissional inválido ou inativo.';end if;
 select coalesce((select revision from gs_private.professional_schedule_versions where organization_id=p_org and professional_id=p_pro),0) into r;
 if p_expected_revision is null or r<>p_expected_revision then raise exception using errcode='40001',message='Os horários foram alterados. Atualize antes de salvar.';end if;
 if p_id is null or p_reason is null or length(btrim(p_reason)) not between 1 and 300 then raise exception using errcode='22023',message='Informe o motivo do bloqueio (até 300 caracteres).';end if;
 select timezone into tz from public.organizations where id=p_org;
 st:=gs_private.schedule_local_instant(p_start_local,tz);en:=gs_private.schedule_local_instant(p_end_local,tz);
 if en<=st or en<=now() or en-st>interval '366 days' then raise exception using errcode='22023',message='Informe um término futuro, depois do início, e duração de até 366 dias.';end if;
 if exists(select 1 from public.time_blocks where id=p_id) then
  if not exists(select 1 from public.time_blocks where id=p_id and organization_id=p_org and professional_id=p_pro) then raise exception using errcode='42501',message='Bloqueio indisponível para este profissional.';end if;
  update public.time_blocks set start_at=st,end_at=en,reason=btrim(p_reason) where id=p_id and organization_id=p_org and professional_id=p_pro;
 else
  insert into public.time_blocks(id,organization_id,professional_id,start_at,end_at,reason) values(p_id,p_org,p_pro,st,en,btrim(p_reason));
 end if;
 return p_id;
end $$;
create or replace function gs_private.delete_time_block(p_org uuid,p_pro uuid,p_id uuid,p_expected_revision bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare r bigint;v_id uuid;
begin
 if auth.uid() is null or not gs_private.has_org_role(p_org,array['owner','manager']) then raise exception using errcode='42501',message='Sem permissão para remover bloqueios.';end if;
 perform gs_private.schedule_lock(p_org);
 select coalesce((select revision from gs_private.professional_schedule_versions where organization_id=p_org and professional_id=p_pro),0) into r;
 if p_expected_revision is null or r<>p_expected_revision then raise exception using errcode='40001',message='Os horários foram alterados. Atualize antes de continuar.';end if;
 delete from public.time_blocks where organization_id=p_org and professional_id=p_pro and id=p_id returning id into v_id;
 if v_id is null then raise exception using errcode='40001',message='O bloqueio não está mais disponível. Atualize a lista.';end if;return v_id;
end $$;

create or replace function public.gs_get_professional_schedule(p_organization_id uuid,p_professional_id uuid,p_from date default null,p_to date default null) returns jsonb language sql stable security invoker set search_path='' as $$select gs_private.get_professional_schedule(p_organization_id,p_professional_id,p_from,p_to)$$;
create or replace function public.gs_save_working_week(p_organization_id uuid,p_professional_id uuid,p_intervals jsonb,p_expected_revision bigint) returns bigint language sql security invoker set search_path='' as $$select gs_private.save_working_week(p_organization_id,p_professional_id,p_intervals,p_expected_revision)$$;
create or replace function public.gs_save_time_block(p_organization_id uuid,p_professional_id uuid,p_id uuid,p_start_local text,p_end_local text,p_reason text,p_expected_revision bigint) returns uuid language sql security invoker set search_path='' as $$select gs_private.save_time_block(p_organization_id,p_professional_id,p_id,p_start_local,p_end_local,p_reason,p_expected_revision)$$;
create or replace function public.gs_delete_time_block(p_organization_id uuid,p_professional_id uuid,p_id uuid,p_expected_revision bigint) returns uuid language sql security invoker set search_path='' as $$select gs_private.delete_time_block(p_organization_id,p_professional_id,p_id,p_expected_revision)$$;

do $$declare f record;begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where
 (n.nspname='gs_private' and p.proname in ('schedule_lock','schedule_contains','schedule_local_instant','schedule_touch','schedule_row_lock','schedule_block_guard','schedule_appointment_guard','get_professional_schedule','save_working_week','save_time_block','delete_time_block')) or
 (n.nspname='public' and p.proname in ('gs_get_professional_schedule','gs_save_working_week','gs_save_time_block','gs_delete_time_block')) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);end loop;
end $$;
grant usage on schema gs_private to authenticated;
grant execute on function gs_private.get_professional_schedule(uuid,uuid,date,date),gs_private.save_working_week(uuid,uuid,jsonb,bigint),gs_private.save_time_block(uuid,uuid,uuid,text,text,text,bigint),gs_private.delete_time_block(uuid,uuid,uuid,bigint) to authenticated;
grant execute on function public.gs_get_professional_schedule(uuid,uuid,date,date),public.gs_save_working_week(uuid,uuid,jsonb,bigint),public.gs_save_time_block(uuid,uuid,uuid,text,text,text,bigint),public.gs_delete_time_block(uuid,uuid,uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
