-- Tony Financial: ejecutar en Supabase > SQL Editor.
create extension if not exists "uuid-ossp";

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  role text not null default 'admin' check (role in ('admin','asesor','cobranza')),
  created_at timestamptz not null default now()
);
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(), full_name text not null, document_id text unique,
  phone text, email text, address text, status text not null default 'activo' check (status in ('activo','inactivo')),
  created_at timestamptz not null default now()
);
alter table public.clients add column if not exists user_id uuid unique references auth.users(id) on delete set null;
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(), make text not null, model text not null, year integer,
  vin text unique, price numeric(12,2) not null check (price >= 0), status text not null default 'disponible'
    check (status in ('disponible','reservado','financiado','vendido')), created_at timestamptz not null default now()
);
create table if not exists public.financings (
  id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients on delete restrict,
  vehicle_id uuid references public.vehicles on delete set null, principal numeric(12,2) not null check (principal > 0),
  annual_rate numeric(5,2) not null default 0, term_months integer not null check (term_months > 0),
  start_date date not null default current_date, status text not null default 'activo' check (status in ('activo','pagado','cancelado')),
  created_at timestamptz not null default now()
);
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(), financing_id uuid not null references public.financings on delete cascade,
  amount numeric(12,2) not null check (amount > 0), paid_at date not null default current_date,
  method text not null default 'efectivo', reference text, notes text,
  payment_provider text, provider_payment_id text, provider_checkout_session_id text,
  payment_status text not null default 'registrado'
    check (payment_status in ('registrado','pendiente','pagado','fallido','reembolsado')),
  payment_link text, created_at timestamptz not null default now()
);

create unique index if not exists payments_provider_checkout_session_id_key
  on public.payments (provider_checkout_session_id)
  where provider_checkout_session_id is not null;

create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null,
  account_holder text not null,
  account_type text not null default 'checking' check (account_type in ('checking','savings')),
  account_number text not null,
  routing_number text not null,
  payment_instructions text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.vehicles enable row level security;
alter table public.financings enable row level security;
alter table public.payments enable row level security;
alter table public.bank_accounts enable row level security;
-- Base para una operación interna: usuarios autenticados acceden a los módulos.
create policy "authenticated access" on public.profiles for all to authenticated using (true) with check (true);
create policy "authenticated access" on public.clients for all to authenticated using (true) with check (true);
create policy "authenticated access" on public.vehicles for all to authenticated using (true) with check (true);
create policy "authenticated access" on public.financings for all to authenticated using (true) with check (true);
create policy "authenticated access" on public.payments for all to authenticated using (true) with check (true);
create policy "authenticated access" on public.bank_accounts for all to authenticated using (true) with check (true);

create or replace function public.create_profile_for_user() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email)); return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.create_profile_for_user();

create or replace view public.financing_balances as
select f.id, f.client_id, f.vehicle_id, f.principal, coalesce(sum(p.amount), 0) as paid,
       f.principal - coalesce(sum(p.amount), 0) as balance
from public.financings f left join public.payments p on p.financing_id = f.id group by f.id;

-- Portal de clientes y comprobantes.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','asesor','cobranza','cliente'));
alter table public.profiles alter column role set default 'cliente';

create or replace function public.create_profile_for_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'cliente');
  update public.clients set user_id = new.id where lower(email) = lower(new.email) and user_id is null;
  return new;
end; $$;

create table if not exists public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  financing_id uuid not null references public.financings on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  file_type text,
  status text not null default 'pendiente' check (status in ('pendiente','aprobado','rechazado')),
  admin_notes text,
  created_at timestamptz not null default now()
);
alter table public.payment_receipts enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-receipts','payment-receipts',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false, file_size_limit=10485760, allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role in ('admin','asesor','cobranza'));
$$;

drop policy if exists "authenticated access" on public.profiles;
drop policy if exists "users read own profile" on public.profiles;
drop policy if exists "admins manage profiles" on public.profiles;
create policy "users read own profile" on public.profiles for select to authenticated using (id=auth.uid());
create policy "admins manage profiles" on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated access" on public.clients;
drop policy if exists "authenticated access" on public.vehicles;
drop policy if exists "authenticated access" on public.financings;
drop policy if exists "authenticated access" on public.payments;
drop policy if exists "authenticated access" on public.bank_accounts;
create policy "admin clients" on public.clients for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "client own profile" on public.clients for select to authenticated using (user_id=auth.uid());
create policy "admin vehicles" on public.vehicles for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "client financed vehicle" on public.vehicles for select to authenticated using (exists(select 1 from public.financings f join public.clients c on c.id=f.client_id where f.vehicle_id=vehicles.id and c.user_id=auth.uid()));
create policy "admin financings" on public.financings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "client own financings" on public.financings for select to authenticated using (exists(select 1 from public.clients c where c.id=financings.client_id and c.user_id=auth.uid()));
create policy "admin payments" on public.payments for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "client own payments" on public.payments for select to authenticated using (exists(select 1 from public.financings f join public.clients c on c.id=f.client_id where f.id=payments.financing_id and c.user_id=auth.uid()));
create policy "admin bank accounts" on public.bank_accounts for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "clients active bank account" on public.bank_accounts for select to authenticated using (is_active=true);
create policy "admin receipts" on public.payment_receipts for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "client own receipts" on public.payment_receipts for select to authenticated using (exists(select 1 from public.clients c where c.id=payment_receipts.client_id and c.user_id=auth.uid()));
create policy "client create receipts" on public.payment_receipts for insert to authenticated with check (exists(select 1 from public.clients c where c.id=payment_receipts.client_id and c.user_id=auth.uid()));
create policy "client upload receipt files" on storage.objects for insert to authenticated with check (bucket_id='payment-receipts' and exists(select 1 from public.clients c where c.id=(storage.foldername(name))[1]::uuid and c.user_id=auth.uid()));
create policy "client view receipt files" on storage.objects for select to authenticated using (bucket_id='payment-receipts' and (public.is_admin() or exists(select 1 from public.clients c where c.id=(storage.foldername(name))[1]::uuid and c.user_id=auth.uid())));
