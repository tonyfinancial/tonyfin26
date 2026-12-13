import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite(),read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
await db.exec(`create role authenticated;create role anon;create schema auth;create schema storage;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`)
await db.exec(read('../supabase/schema.sql').replace('create extension if not exists "uuid-ossp";',''))
await db.exec(read('../supabase/20261017_operations.sql'));await db.exec(read('../supabase/20261017_access.sql'));await db.exec(read('../supabase/20261017_completion.sql'));await db.exec(read('../supabase/20261017_completion.sql'))
await db.exec(`grant usage on schema public,auth,storage to authenticated,anon;grant select,insert,update,delete on all tables in schema public,storage to authenticated;revoke insert,update,delete on tf_audit from authenticated;`)
// Reproduce explicit Supabase anon defaults, then verify least-privilege RPC migration.
await db.exec('grant execute on all functions in schema public to anon')
await db.exec(read('../supabase/20261030_function_permissions.sql'))
await db.exec(read('../supabase/20261030_function_permissions.sql'))
const restricted=['tf_save_financing(jsonb,uuid)','tf_register_payment(jsonb)','tf_save_contract_draft(uuid,jsonb)','tf_review_receipt(uuid,text,text,jsonb)','tf_void_payment(uuid,text)','tf_access_candidate(uuid)','tf_link_client(uuid,uuid,text)','tf_claim_client()','tf_deposit_details(uuid)','tf_owner_admin()']
for(const signature of restricted){
 const r=(await db.query("select has_function_privilege('anon',$1,'execute') a,has_function_privilege('authenticated',$1,'execute') u",['public.'+signature])).rows[0]
 assert.equal(r.a,false,signature+' must reject anonymous invocation');assert.equal(r.u,true,signature+' must preserve authenticated access')
}
console.log('PASS production-style explicit anon grants removed for 10 RPCs; authenticated grants retained; migration idempotent')
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003']
for(let i=0;i<ids.length;i++)await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[ids[i],`qa-${i}@example.invalid`])
await db.query("update profiles set role='admin' where id=$1",[ids[0]])
const c=(await db.query("insert into clients(full_name,email) values('QA CLIENT','qa-1@example.invalid') returning id")).rows[0].id
const v=(await db.query("insert into vehicles(make,model,price) values('QA','NO REAL',1200) returning id")).rows[0].id
const session=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);await db.exec(`set role ${role}`)}
await session(ids[0]);const f=(await db.query('select tf_save_financing($1::jsonb) id',[JSON.stringify({client_id:c,vehicle_id:v,principal:1000,down_payment:200,annual_rate:0,term_months:2,payment_frequency:'mensual',start_date:'2026-01-01'})])).rows[0].id
const receipt=(await db.query("insert into payment_receipts(client_id,financing_id,storage_path,file_name) values($1,$2,$3,'QA.pdf') returning id",[c,f,c+'/qa.pdf'])).rows[0].id
await session(ids[1]);assert.equal((await db.query('select tf_claim_client() id')).rows[0].id,c)
await assert.rejects(db.query("select tf_review_receipt($1,'aprobado','QA test', $2::jsonb)",[receipt,JSON.stringify({amount:100,paid_at:'2026-10-17',method:'transferencia'})]),/administrativo/)
await assert.rejects(db.query('select tf_access_candidate($1)',[c]),/administrador/)
await session(ids[0]);const pay=(await db.query("select tf_review_receipt($1,'aprobado','QA depósito verificado',$2::jsonb) id",[receipt,JSON.stringify({amount:100,paid_at:'2026-10-17',method:'transferencia',reference:'QA'})])).rows[0].id
await assert.rejects(db.query("select tf_review_receipt($1,'aprobado','QA intento duplicado',$2::jsonb)",[receipt,JSON.stringify({amount:100,paid_at:'2026-10-17',method:'transferencia'})]),/ya fue revisado/)
assert.equal(Number((await db.query('select count(*) n from payments')).rows[0].n),1)
assert.equal(Number((await db.query('select balance from financing_balances where id=$1',[f])).rows[0].balance),900)
await db.query("select tf_void_payment($1,'QA anulación de prueba')",[pay]);assert.equal(Number((await db.query('select balance from financing_balances where id=$1',[f])).rows[0].balance),1000)
assert.equal((await db.query('select status from payment_receipts where id=$1',[receipt])).rows[0].status,'rechazado')
await assert.rejects(db.query("select tf_void_payment($1,'QA intento repetido')",[pay]),/no puede/)
const full=(await db.query('select tf_register_payment($1::jsonb) id',[JSON.stringify({financing_id:f,amount:1000,paid_at:'2026-10-17',method:'efectivo'})])).rows[0].id
assert.equal((await db.query('select status from financings where id=$1',[f])).rows[0].status,'pagado')
await db.query("select tf_void_payment($1,'QA reapertura de contrato')",[full]);assert.equal((await db.query('select status from financings where id=$1',[f])).rows[0].status,'activo');assert.equal((await db.query('select status from vehicles where id=$1',[v])).rows[0].status,'financiado')
await db.query("insert into bank_accounts(bank_name,account_holder,account_number,routing_number) values('QA','QA','12345','123456789')")
await session(ids[1]);assert.equal((await db.query('select * from tf_deposit_details($1)',[f])).rows.length,1)
await session(ids[2]);await assert.rejects(db.query('select * from tf_deposit_details($1)',[f]),/propio/);assert.equal((await db.query('select * from bank_accounts')).rows.length,0)
await db.exec('reset role');const other=(await db.query("insert into clients(full_name,email) values('QA OTHER','qa-2@example.invalid') returning id")).rows[0].id
await session(ids[0]);const candidates=(await db.query('select * from tf_access_candidate($1)',[other])).rows;assert.equal(candidates[0].user_id,ids[2]);await db.query("select tf_link_client($1,$2,'QA identidad verificada')",[other,ids[2]])
await db.query("select tf_save_contract_draft($1,$2::jsonb)",[f,JSON.stringify({buyer:'QA',clauses:'QA DRAFT'})]);await session(ids[1]);await assert.rejects(db.query('select tf_save_contract_draft($1,$2::jsonb)',[f,'{}']),/administrativo/)
await assert.rejects(db.query("insert into tf_audit(action,entity_id) values('fake',$1)",[f]),/permission/)
await db.exec('reset role');await db.query('update auth.users set email_confirmed_at=null where id=$1',[ids[2]]);await session(ids[2]);assert.equal((await db.query('select tf_claim_client() id')).rows[0].id,null)
await db.exec('reset role');await db.query("update profiles set role='asesor' where id=$1",[ids[2]]);await session(ids[2]);await assert.rejects(db.query("select tf_void_payment($1,'QA asesor no autorizado')",[full]),/Solo un administrador/)
await session(null,'anon');await assert.rejects(db.query('select tf_access_candidate($1)',[c]),/permission/)
console.log('PASS completion: idempotent migration, verified linkage, receipt approval once, client denial, void/reopen, bank isolation, draft access and immutable audit')
await db.close()
