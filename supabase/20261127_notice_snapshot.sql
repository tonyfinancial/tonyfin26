-- Lectura manual únicamente. No modifica datos ni envía correos.
-- Una sola sentencia proporciona una instantánea coherente para el cálculo.
create or replace function public.tf_notice_snapshot()
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
begin
  if not coalesce(public.tf_owner_admin(), false) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'financings', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'status', f.status, 'terms_version', f.terms_version,
        'repayment_schedule', f.repayment_schedule
      ) order by f.id) from public.financings f where f.status = 'activo'), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'financing_id', p.financing_id, 'amount', p.amount,
        'paid_at', p.paid_at, 'payment_status', p.payment_status
      ) order by p.id) from public.payments p join public.financings f on f.id = p.financing_id
        where f.status = 'activo'), '[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.tf_notice_snapshot() from public, anon;
grant execute on function public.tf_notice_snapshot() to authenticated;
