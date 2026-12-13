-- Refuerzo de acceso: respeta el usuario que consulta y sus contratos.
-- No elimina registros ni modifica los roles de usuarios existentes.
begin;
create or replace view public.financing_balances with (security_invoker=true) as
select f.id,f.client_id,f.vehicle_id,f.principal,coalesce(p.paid,0) as paid,
 greatest(0,public.tf_total(f)-coalesce(p.paid,0)) as balance
from public.financings f left join lateral (
 select sum(amount) as paid from public.payments p where p.financing_id=f.id
 and p.payment_status in ('registrado','pagado')
 and p.paid_at<=(now() at time zone 'America/Chicago')::date
) p on true;
drop policy if exists "client create receipts" on public.payment_receipts;
create policy "client create receipts" on public.payment_receipts for insert to authenticated
with check (
 status='pendiente' and admin_notes is null
 and exists(
  select 1 from public.clients c join public.financings f on f.client_id=c.id
  where c.id=payment_receipts.client_id and c.user_id=auth.uid()
   and f.id=payment_receipts.financing_id and f.status='activo'
 )
 and (storage.foldername(storage_path))[1]=client_id::text
 and exists(select 1 from storage.objects o where o.bucket_id='payment-receipts' and o.name=payment_receipts.storage_path)
);
commit;
notify pgrst,'reload schema';
