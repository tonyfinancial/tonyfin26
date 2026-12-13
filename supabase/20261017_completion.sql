-- Funciones operativas y auditoría. No elimina registros existentes.
begin;
alter table public.financings add column if not exists contract_draft jsonb;
create or replace function public.tf_save_contract_draft(contract_id uuid,draft jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Acceso administrativo requerido'; end if;
 if jsonb_typeof(draft)<>'object' or length(draft::text)>30000 then raise exception 'Borrador inválido o demasiado largo'; end if;
 update public.financings set contract_draft=draft where id=contract_id;
 if not found then raise exception 'Contrato no encontrado'; end if;
end $$;
alter table public.payments add column if not exists voided_at timestamptz;
alter table public.payments add column if not exists voided_by uuid references auth.users(id);
alter table public.payments add column if not exists void_reason text;
alter table public.payment_receipts add column if not exists payment_id uuid references public.payments(id);
alter table public.payment_receipts add column if not exists reviewed_at timestamptz;
alter table public.payment_receipts add column if not exists reviewed_by uuid references auth.users(id);
create unique index if not exists tf_receipt_payment_unique on public.payment_receipts(payment_id) where payment_id is not null;
create table if not exists public.tf_audit(
 id uuid primary key default gen_random_uuid(),actor uuid references auth.users(id),action text not null,
 entity_id uuid not null,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
);
alter table public.tf_audit enable row level security;
create or replace function public.tf_owner_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
revoke all on function public.tf_owner_admin() from public;
grant execute on function public.tf_owner_admin() to authenticated;
drop policy if exists "tf audit read" on public.tf_audit;
create policy "tf audit read" on public.tf_audit for select to authenticated using(public.tf_owner_admin());
grant select on public.tf_audit to authenticated;
revoke insert,update,delete on public.tf_audit from authenticated,anon;

create or replace function public.tf_review_receipt(receipt_id uuid,decision text,note text,payment_record jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare r public.payment_receipts; target uuid;
begin
 if not public.is_admin() then raise exception 'Acceso administrativo requerido'; end if;
 select * into r from public.payment_receipts where id=receipt_id;
 if not found then raise exception 'Comprobante no encontrado'; end if;
 perform 1 from public.financings where id=r.financing_id for update;
 select * into r from public.payment_receipts where id=receipt_id for update;
 if r.status<>'pendiente' or r.payment_id is not null then raise exception 'Este comprobante ya fue revisado'; end if;
 if decision not in ('aprobado','rechazado') or decision is null then raise exception 'Decisión inválida'; end if;
 if length(trim(coalesce(note,'')))<5 then raise exception 'Escribe una nota de revisión'; end if;
 if decision='aprobado' then
  if not exists(select 1 from public.financings where id=r.financing_id and client_id=r.client_id) then raise exception 'Contrato y cliente no coinciden'; end if;
  target=public.tf_register_payment(payment_record||jsonb_build_object('financing_id',r.financing_id));
 end if;
 update public.payment_receipts set status=decision,admin_notes=trim(note),payment_id=target,reviewed_at=now(),reviewed_by=auth.uid() where id=receipt_id;
 insert into public.tf_audit(actor,action,entity_id,details) values(auth.uid(),'receipt_'||decision,receipt_id,jsonb_build_object('payment_id',target,'note',trim(note)));
 return target;
end $$;

create or replace function public.tf_void_payment(payment_id uuid,reason text) returns void
language plpgsql security definer set search_path=public as $$
declare p public.payments; f public.financings; remaining numeric;
begin
 if not public.tf_owner_admin() then raise exception 'Solo un administrador puede anular pagos'; end if;
 if length(trim(coalesce(reason,'')))<10 then raise exception 'Describe el motivo (mínimo 10 caracteres)'; end if;
 select * into p from public.payments where id=payment_id;
 if not found then raise exception 'Pago no encontrado'; end if;
 select * into f from public.financings where id=p.financing_id for update;
 select * into p from public.payments where id=payment_id for update;
 if p.voided_at is not null or p.payment_status not in ('registrado','pagado') then raise exception 'El pago no puede anularse'; end if;
 if f.status='cancelado' then raise exception 'Revisa primero el contrato cancelado'; end if;
 if f.vehicle_id is not null then
  perform 1 from public.vehicles where id=f.vehicle_id for update;
  if exists(select 1 from public.financings where vehicle_id=f.vehicle_id and id<>f.id and status='activo') then raise exception 'El vehículo tiene otro contrato activo'; end if;
 end if;
 update public.payments set payment_status='reembolsado',voided_at=now(),voided_by=auth.uid(),void_reason=trim(reason) where id=payment_id;
 select public.tf_total(f)-coalesce(sum(amount),0) into remaining from public.payments where financing_id=f.id and payment_status in ('registrado','pagado');
 if remaining>0 then
  update public.financings set status='activo' where id=f.id;
  if f.vehicle_id is not null then update public.vehicles set status='financiado' where id=f.vehicle_id; end if;
 end if;
 update public.payment_receipts set status='rechazado',admin_notes='Pago anulado: '||trim(reason),reviewed_at=now(),reviewed_by=auth.uid() where payment_receipts.payment_id=tf_void_payment.payment_id;
 insert into public.tf_audit(actor,action,entity_id,details) values(auth.uid(),'payment_voided',payment_id,jsonb_build_object('reason',trim(reason),'amount',p.amount,'financing_id',f.id));
end $$;

create or replace function public.tf_access_candidate(client_id uuid)
returns table(user_id uuid,email text,confirmed boolean,linked_client text)
language plpgsql security definer set search_path=public as $$
begin
 if not public.tf_owner_admin() then raise exception 'Solo administrador'; end if;
 return query select u.id,u.email,u.email_confirmed_at is not null,c.full_name from auth.users u join public.profiles p on p.id=u.id and p.role='cliente'
 left join public.clients c on c.user_id=u.id where lower(trim(u.email))=(select lower(trim(x.email)) from public.clients x where x.id=client_id);
end $$;
create or replace function public.tf_link_client(client_id uuid,access_id uuid,reason text) returns void
language plpgsql security definer set search_path=public as $$
declare c public.clients; u auth.users;
begin
 if not public.tf_owner_admin() then raise exception 'Solo administrador'; end if;
 if length(trim(coalesce(reason,'')))<10 then raise exception 'Anota cómo verificaste la identidad'; end if;
 select * into c from public.clients where id=client_id for update;
 if not found or c.user_id is not null then raise exception 'Expediente no encontrado o ya vinculado'; end if;
 select * into u from auth.users where id=access_id;
 if not found or u.email_confirmed_at is null or lower(trim(u.email))<>lower(trim(coalesce(c.email,''))) or not exists(select 1 from public.profiles where id=u.id and role='cliente') then raise exception 'El acceso debe ser de cliente con correo coincidente y confirmado'; end if;
 if exists(select 1 from public.clients where user_id=u.id) then raise exception 'Este acceso ya tiene expediente'; end if;
 update public.clients set user_id=u.id where id=c.id;
 insert into public.tf_audit(actor,action,entity_id,details) values(auth.uid(),'client_linked',c.id,jsonb_build_object('access_id',u.id,'reason',trim(reason)));
end $$;
-- Los accesos nuevos no se vinculan antes de confirmar el correo.
create or replace function public.create_profile_for_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,full_name,role) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',new.email),'cliente');
 return new;
end $$;
create or replace function public.tf_claim_client() returns uuid language plpgsql security definer set search_path=public as $$
declare u auth.users; target uuid; matches integer;
begin
 select * into u from auth.users where id=auth.uid();
 if not found or u.email_confirmed_at is null or not exists(select 1 from public.profiles where id=u.id and role='cliente') then return null; end if;
 select id into target from public.clients where user_id=u.id;
 if target is not null then return target; end if;
 select count(*) into matches from public.clients where lower(trim(email))=lower(trim(u.email));
 if matches<>1 then return null; end if;
 select id into target from public.clients where lower(trim(email))=lower(trim(u.email)) and user_id is null for update;
 if target is not null then
  update public.clients set user_id=u.id where id=target and user_id is null;
  insert into public.tf_audit(actor,action,entity_id,details) values(u.id,'client_claimed_verified',target,jsonb_build_object('email',u.email));
 end if;
 return target;
end $$;
drop policy if exists "clients active bank account" on public.bank_accounts;
create policy "clients active bank account" on public.bank_accounts for select to authenticated using(is_active and exists(select 1 from public.clients c join public.financings f on f.client_id=c.id where c.user_id=auth.uid() and f.status='activo'));
create or replace function public.tf_deposit_details(contract_id uuid)
returns table(bank_name text,account_holder text,account_type text,account_number text,routing_number text,payment_instructions text)
language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from public.clients c join public.financings f on f.client_id=c.id join auth.users u on u.id=c.user_id where f.id=contract_id and f.status='activo' and c.user_id=auth.uid() and u.email_confirmed_at is not null) then raise exception 'Requiere un contrato propio activo y correo confirmado'; end if;
 return query select b.bank_name,b.account_holder,b.account_type,b.account_number,b.routing_number,b.payment_instructions from public.bank_accounts b where b.is_active order by b.created_at desc limit 1;
end $$;
revoke all on function public.tf_save_contract_draft(uuid,jsonb),public.tf_review_receipt(uuid,text,text,jsonb),public.tf_void_payment(uuid,text),public.tf_access_candidate(uuid),public.tf_link_client(uuid,uuid,text),public.tf_claim_client(),public.tf_deposit_details(uuid) from public;
grant execute on function public.tf_save_contract_draft(uuid,jsonb),public.tf_review_receipt(uuid,text,text,jsonb),public.tf_void_payment(uuid,text),public.tf_access_candidate(uuid),public.tf_link_client(uuid,uuid,text),public.tf_claim_client(),public.tf_deposit_details(uuid) to authenticated;
commit;
notify pgrst,'reload schema';
