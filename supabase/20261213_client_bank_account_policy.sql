-- Permite que solo un cliente vinculado vea los datos de la cuenta activa
-- que necesita para realizar un depósito. Los administradores conservan su
-- política existente de gestión de bank_accounts.
begin;

drop policy if exists "client active bank account linked" on public.bank_accounts;

create policy "client active bank account linked"
  on public.bank_accounts
  for select
  to authenticated
  using (
    is_active = true
    and exists (
      select 1
      from public.clients c
      where c.user_id = (select auth.uid())
    )
  );

commit;
