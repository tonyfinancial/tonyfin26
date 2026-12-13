-- Historial mínimo, sin datos de clientes ni secretos.
create table if not exists public.tf_notice_checks (
 id uuid primary key default gen_random_uuid(), started_at timestamptz not null default now(),
 finished_at timestamptz, source text not null default 'manual' check(source in ('manual','scheduled')), status text not null check(status in ('running','no_overdue','sent','already_claimed','unknown','error'))
);
alter table public.tf_notice_checks add column if not exists source text not null default 'manual' check(source in ('manual','scheduled'));
alter table public.tf_notice_checks enable row level security;
revoke all on public.tf_notice_checks from public,anon,authenticated;
create or replace function public.tf_notice_check_start_source(p_source text) returns uuid language plpgsql security definer set search_path=public as $$
declare target uuid; begin if p_source is null or p_source not in ('manual','scheduled') then raise exception 'Origen inválido'; end if; insert into public.tf_notice_checks(status,source) values('running',p_source) returning id into target; return target; end $$;
create or replace function public.tf_notice_check_finish(p_id uuid,p_status text) returns void language plpgsql security definer set search_path=public as $$
begin if p_status not in ('no_overdue','sent','already_claimed','unknown','error') or p_status is null then raise exception 'Estado inválido'; end if;
 update public.tf_notice_checks set status=p_status,finished_at=now() where id=p_id and status='running'; if not found then raise exception 'Revisión inexistente o ya cerrada'; end if; end $$;
revoke all on function public.tf_notice_check_start_source(text),public.tf_notice_check_finish(uuid,text) from public,anon,authenticated;
grant execute on function public.tf_notice_check_start_source(text),public.tf_notice_check_finish(uuid,text) to service_role;
create or replace function public.tf_notice_monitor() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare last_check public.tf_notice_checks%rowtype; enabled boolean; local_now timestamp;
begin
 if not coalesce(public.tf_owner_admin(),false) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 select coalesce(bool_or(active),false) into enabled from cron.job where jobname='tf-avisos-atraso-diario';
 select * into last_check from public.tf_notice_checks where source='scheduled' order by started_at desc limit 1;
 local_now:=now() at time zone 'America/Chicago';
 return jsonb_build_object('enabled',enabled,'status',coalesce(last_check.status,'never'),
  'started_at',last_check.started_at,'finished_at',last_check.finished_at,
  'missing_today', local_now::time >= time '08:05' and (last_check.started_at is null or (last_check.started_at at time zone 'America/Chicago')::date < local_now::date));
end $$;
revoke all on function public.tf_notice_monitor() from public,anon;
grant execute on function public.tf_notice_monitor() to authenticated;
