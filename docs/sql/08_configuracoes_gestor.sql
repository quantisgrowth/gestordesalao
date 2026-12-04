-- Complemento aos SQLs 1 e 2: edição das configurações pelo owner/manager.
-- Aplicar inteiro no SQL Editor. Não repetir os SQLs de fundação.
-- Preserva RLS e as políticas por empresa já instaladas.
begin;

-- A instalação original fixava a janela de chamada em cinco minutos.
-- Só substitui esse CHECK simples; uma regra diferente exige revisão explícita.
do $settings$
declare c record; definition text;
begin
 if not exists (select 1 from pg_class where oid='public.organizations'::regclass and relrowsecurity)
 or not exists (select 1 from pg_class where oid='public.settings'::regclass and relrowsecurity) then
  raise exception 'RLS ausente. Revise a instalação antes de liberar edição.';
 end if;
 for c in select conname, pg_get_constraintdef(oid) as definition
  from pg_constraint
  where conrelid='public.settings'::regclass and contype='c'
  and pg_get_constraintdef(oid) like '%call_response_minutes%'
 loop
  if c.conname='settings_call_response_editable_range' then continue; end if;
  definition := regexp_replace(lower(c.definition),'[[:space:]()]','','g');
  if definition <> 'checkcall_response_minutes=5' then
   raise exception 'Regra de chamada não reconhecida (%): %. Nenhuma alteração aplicada.',c.conname,c.definition;
  end if;
  execute format('alter table public.settings drop constraint %I',c.conname);
 end loop;
 if not exists(select 1 from pg_constraint where conrelid='public.settings'::regclass
   and conname='settings_call_response_editable_range') then
  alter table public.settings add constraint settings_call_response_editable_range
   check(call_response_minutes between 1 and 60);
 end if;
end $settings$;

-- Colunas comerciais apenas: ID, status, assinatura, papéis e empresa não são editáveis.
grant update(name,slug,address,contact_phone,timezone) on public.organizations to authenticated;
grant update(
 specific_queue_enabled,any_available_queue_enabled,
 online_booking_enabled,public_page_enabled,public_queue_enabled,
 buffer_minutes,call_response_minutes,lateness_minutes,cancellation_hours,
 minimum_booking_lead_minutes,maximum_booking_horizon_days
) on public.settings to authenticated;

notify pgrst,'reload schema';
commit;
