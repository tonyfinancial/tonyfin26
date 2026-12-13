-- Tony Financial: actualización aditiva. Ejecutar una sola vez en SQL Editor.
-- No borra clientes, vehículos, contratos, pagos ni archivos existentes.
begin;
alter table public.financings add column if not exists down_payment numeric(12,2) not null default 0 check(down_payment>=0);
alter table public.financings add column if not exists payment_frequency text not null default 'mensual' check(payment_frequency in ('mensual','semanal','bisemanal'));
alter table public.financings add column if not exists terms_version integer not null default 1;
alter table public.financings add column if not exists repayment_schedule jsonb;

-- Amortización en centavos: interés sobre saldo, tasa nominal anual / períodos.
create or replace function public.tf_schedule(p numeric,r numeric,m integer,f text,s date)
returns jsonb language plpgsql immutable set search_path=public as $$
declare periods integer; n integer; rate numeric; installment bigint; balance bigint; interest bigint; capital bigint; d date; result jsonb='[]'::jsonb;
begin
 if p<=0 or r<0 or r>100 or m<1 or m>600 or f not in ('mensual','semanal','bisemanal') or s is null then raise exception 'Condiciones inválidas'; end if;
 periods=case f when 'mensual' then 12 when 'semanal' then 52 else 26 end;
 n=ceil(m*periods/12.0); rate=r/100/periods; balance=round(p*100);
 installment=round(case when rate=0 then balance::numeric/n else balance*rate/(1-power(1+rate,-n)) end);
 for i in 1..n loop
  interest=round(balance*rate);
  capital=case when i=n then balance else least(balance,greatest(0,installment-interest)) end;
  d=case when f='mensual' then (s+make_interval(months=>i))::date else s+i*(case when f='semanal' then 7 else 14 end) end;
  result=result||jsonb_build_array(jsonb_build_object('number',i,'due',d,'amount',(capital+interest)/100.0,'principal',capital/100.0,'interest',interest/100.0));
  balance=balance-capital;
 end loop;
 return result;
end $$;

create or replace function public.tf_total(f public.financings) returns numeric
language sql immutable set search_path=public as $$
 select case when f.terms_version=2 then (select coalesce(sum((x->>'amount')::numeric),0) from jsonb_array_elements(f.repayment_schedule) x) else f.principal end;
$$;

-- Las escrituras del contrato, la reserva del vehículo y el calendario son atómicas.
create or replace function public.tf_save_financing(record jsonb, financing_id uuid default null)
returns uuid language plpgsql security invoker set search_path=public as $$
declare target uuid; old public.financings; vehicle uuid; schedule jsonb;
begin
 if not public.is_admin() then raise exception 'Acceso administrativo requerido'; end if;
 if financing_id is not null then
  select * into old from public.financings where id=financing_id for update;
  if not found then raise exception 'Contrato no encontrado'; end if;
  if exists(select 1 from public.payments where payments.financing_id=old.id) then raise exception 'El contrato tiene pagos: no se pueden modificar sus condiciones'; end if;
 end if;
 vehicle=nullif(record->>'vehicle_id','')::uuid;
 if vehicle is not null then
  perform 1 from public.vehicles where id=vehicle for update;
  if not found then raise exception 'Vehículo no encontrado'; end if;
  if exists(select 1 from public.financings where vehicle_id=vehicle and status='activo' and id is distinct from financing_id) then raise exception 'El vehículo ya tiene un financiamiento activo'; end if;
  if vehicle is distinct from old.vehicle_id and not exists(select 1 from public.vehicles where id=vehicle and status='disponible') then raise exception 'El vehículo no está disponible'; end if;
 end if;
 if not exists(select 1 from public.clients where id=(record->>'client_id')::uuid and status='activo') then raise exception 'Selecciona un cliente activo'; end if;
 if (record->>'down_payment')::numeric<0 then raise exception 'Enganche inválido'; end if;
 schedule=public.tf_schedule((record->>'principal')::numeric,(record->>'annual_rate')::numeric,(record->>'term_months')::integer,record->>'payment_frequency',(record->>'start_date')::date);
 if financing_id is null then
  insert into public.financings(client_id,vehicle_id,principal,annual_rate,term_months,start_date,status,down_payment,payment_frequency,terms_version,repayment_schedule)
  values((record->>'client_id')::uuid,vehicle,(record->>'principal')::numeric,(record->>'annual_rate')::numeric,(record->>'term_months')::integer,(record->>'start_date')::date,'activo',(record->>'down_payment')::numeric,record->>'payment_frequency',2,schedule) returning id into target;
 else
  update public.financings set client_id=(record->>'client_id')::uuid,vehicle_id=vehicle,principal=(record->>'principal')::numeric,annual_rate=(record->>'annual_rate')::numeric,term_months=(record->>'term_months')::integer,start_date=(record->>'start_date')::date,down_payment=(record->>'down_payment')::numeric,payment_frequency=record->>'payment_frequency',terms_version=2,repayment_schedule=schedule where id=financing_id returning id into target;
 end if;
 if old.vehicle_id is not null and old.vehicle_id is distinct from vehicle then update public.vehicles set status='disponible' where id=old.vehicle_id; end if;
 if vehicle is not null then update public.vehicles set status='financiado' where id=vehicle; end if;
 return target;
end $$;

create or replace function public.tf_register_payment(record jsonb) returns uuid
language plpgsql security invoker set search_path=public as $$
declare f public.financings; paid numeric; amount numeric; target uuid;
begin
 if not public.is_admin() then raise exception 'Acceso administrativo requerido'; end if;
 select * into f from public.financings where id=(record->>'financing_id')::uuid for update;
 if not found or f.status<>'activo' then raise exception 'El contrato no está activo'; end if;
 amount=(record->>'amount')::numeric;
 if amount is null or amount<=0 or amount<>round(amount,2) then raise exception 'Importe inválido'; end if;
 if (record->>'paid_at')::date>(now() at time zone 'America/Chicago')::date or (record->>'paid_at')::date<f.start_date then raise exception 'Fecha de pago fuera del período permitido'; end if;
 if record->>'method' not in ('efectivo','transferencia','tarjeta','cheque') then raise exception 'Método de pago inválido'; end if;
 select coalesce(sum(p.amount),0) into paid from public.payments p where p.financing_id=f.id and p.payment_status in ('registrado','pagado');
 if amount>public.tf_total(f)-paid then raise exception 'El pago supera el saldo pendiente'; end if;
 insert into public.payments(financing_id,amount,paid_at,method,reference,notes,payment_status) values(f.id,amount,(record->>'paid_at')::date,record->>'method',nullif(record->>'reference',''),nullif(record->>'notes',''),'registrado') returning id into target;
 if paid+amount>=public.tf_total(f) then
  update public.financings set status='pagado' where id=f.id;
  if f.vehicle_id is not null then update public.vehicles set status='vendido' where id=f.vehicle_id; end if;
 end if;
 return target;
end $$;
revoke all on function public.tf_save_financing(jsonb,uuid) from public;
revoke all on function public.tf_register_payment(jsonb) from public;
grant execute on function public.tf_save_financing(jsonb,uuid) to authenticated;
grant execute on function public.tf_register_payment(jsonb) to authenticated;

create table if not exists public.client_documents(
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete restrict,
 category text not null check(category in ('identificacion','contrato','otro')), file_name text not null, storage_path text not null unique,
 created_at timestamptz not null default now()
);
alter table public.client_documents enable row level security;
drop policy if exists "tf admin documents" on public.client_documents;
create policy "tf admin documents" on public.client_documents for all to authenticated using(public.is_admin()) with check(public.is_admin());
grant select,insert,update,delete on public.client_documents to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('client-documents','client-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
drop policy if exists "tf admin document files" on storage.objects;
create policy "tf admin document files" on storage.objects for all to authenticated using(bucket_id='client-documents' and public.is_admin()) with check(bucket_id='client-documents' and public.is_admin() and exists(select 1 from public.clients where id::text=(storage.foldername(name))[1]));
commit;
notify pgrst,'reload schema';
