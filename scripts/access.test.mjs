import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`create role authenticated;create role anon;create schema auth;create schema storage;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`)
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
await db.exec(read('../supabase/schema.sql').replace('create extension if not exists "uuid-ossp";',''))
await db.exec(read('../supabase/20261017_operations.sql'))
if(process.argv.includes('--fixed'))await db.exec(read('../supabase/20261017_access.sql'))
await db.exec(`grant usage on schema public,auth,storage to authenticated,anon;
grant select,insert,update,delete on all tables in schema public,storage to authenticated,anon;`)
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005']
for(let i=0;i<ids.length;i++)await db.query('insert into auth.users(id,email) values($1,$2)',[ids[i],`qa-${i}@example.invalid`])
await db.query("update profiles set role='admin' where id=$1",[ids[0]])
await db.query("update profiles set role='asesor' where id=$1",[ids[3]])
await db.query("update profiles set role='cobranza' where id=$1",[ids[4]])
const c=[];const f=[]
for(let i=1;i<=2;i++){
 c.push((await db.query("insert into clients(full_name,user_id) values($1,$2) returning id",[`QA ${i}`,ids[i]])).rows[0].id)
 f.push((await db.query("insert into financings(client_id,principal,annual_rate,term_months,start_date,status) values($1,100,0,2,'2026-01-01','activo') returning id",[c[i-1]])).rows[0].id)
 await db.query("insert into payments(financing_id,amount,paid_at) values($1,10,'2026-02-01')",[f[i-1]])
}
await db.query("insert into payments(financing_id,amount,paid_at,payment_status) values($1,50,'2026-02-01','pendiente')",[f[0]])
const session=async(id,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);await db.exec(`set role ${role}`)}
const count=async(table)=>(await db.query(`select count(*)::int n from ${table}`)).rows[0].n
const fails=[];const check=(test,ok)=>{console.log(`${ok?'PASS':'FAIL'} ${test}`);if(!ok)fails.push(test)}
const denied=async(sql,args=[])=>{try{await db.query(sql,args);return false}catch{return true}}
await session(null,'anon')
check('Anonymous cannot read clients/loans/payments',await count('clients')===0&&await count('financings')===0&&await count('payments')===0)
check('Anonymous cannot read balance view',await count('financing_balances')===0)
await session(ids[1])
check('Client sees only own client, loan and payments',await count('clients')===1&&await count('financings')===1&&await count('payments')===2)
check('Client balance view cannot expose another client',await count('financing_balances')===1)
check('Balance view excludes pending payments',Number((await db.query('select paid from financing_balances where id=$1',[f[0]])).rows[0]?.paid)===10)
check('Client cannot read staff documents',await count('client_documents')===0)
const promote=await db.query("update profiles set role='admin' where id=$1 returning id",[ids[1]])
check('Client cannot promote own role',promote.rows.length===0)
check('Client cannot invoke staff financing function',await denied("select tf_save_financing('{}'::jsonb)"))
const insertReceipt='insert into payment_receipts(client_id,financing_id,storage_path,file_name,status) values($1,$2,$3,$4,$5)'
check('Client cannot attach a receipt to another client loan',await denied(insertReceipt,[c[0],f[1],`${c[0]}/cross.pdf`,'cross.pdf','pendiente']))
check('Client cannot self-approve a receipt',await denied(insertReceipt,[c[0],f[0],`${c[0]}/approved.pdf`,'approved.pdf','aprobado']))
check('Client cannot point receipt to another client storage folder',await denied(insertReceipt,[c[0],f[0],`${c[1]}/foreign.pdf`,'foreign.pdf','pendiente']))
await db.query("insert into storage.objects(bucket_id,name) values('payment-receipts',$1)",[`${c[0]}/valid.pdf`])
check('Client cannot upload into another client folder',await denied("insert into storage.objects(bucket_id,name) values('payment-receipts',$1)",[`${c[1]}/forged.pdf`]))
await db.query(insertReceipt,[c[0],f[0],`${c[0]}/valid.pdf`,'valid.pdf','pendiente'])
check('Client can submit own pending receipt',(await db.query('select count(*)::int n from payment_receipts where storage_path=$1',[`${c[0]}/valid.pdf`])).rows[0].n===1)
for(const [i,label] of [[0,'Admin'],[3,'Advisor'],[4,'Collections']]){
 await session(ids[i]);check(`${label} retains authorized operational access`,await count('clients')===2&&await count('financings')===2)
}
await db.close()
assert.deepEqual(fails,[],`Access regressions: ${fails.join('; ')}`)
