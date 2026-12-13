import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { makeSchedule, account, dueDate } from '../src/lib/finance.mjs'
const db=new PGlite()
await db.exec(`create role authenticated; create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
create function public.is_admin() returns boolean language sql stable as $$ select current_setting('tf.admin',true)='yes' $$;
set tf.admin='yes';
create table clients(id uuid primary key default gen_random_uuid(),full_name text,status text default 'activo');
create table vehicles(id uuid primary key default gen_random_uuid(),make text,status text default 'disponible');
create table financings(id uuid primary key default gen_random_uuid(),client_id uuid references clients,vehicle_id uuid references vehicles,principal numeric(12,2) not null check(principal>0),annual_rate numeric(5,2),term_months integer,start_date date,status text,created_at timestamptz default now());
create table payments(id uuid primary key default gen_random_uuid(),financing_id uuid references financings,amount numeric(12,2),paid_at date,method text,reference text,notes text,payment_status text default 'registrado');`)
const migration=readFileSync(new URL('../supabase/20261017_operations.sql',import.meta.url),'utf8')
await db.exec(migration);await db.exec(migration)
console.log('PASS migration applies and can be repeated')
const client=(await db.query("insert into clients(full_name) values('QA isolated') returning id")).rows[0].id
const vehicle=(await db.query("insert into vehicles(make) values('QA isolated') returning id")).rows[0].id
const record={client_id:client,vehicle_id:vehicle,principal:10000,down_payment:2000,annual_rate:12,term_months:12,payment_frequency:'mensual',start_date:'2025-01-31'}
const id=(await db.query('select tf_save_financing($1::jsonb) id',[JSON.stringify(record)])).rows[0].id
const getLoan=async()=> (await db.query('select * from financings where id=$1',[id])).rows[0]
const loan=await getLoan()
assert.equal((await db.query('select status from vehicles where id=$1',[vehicle])).rows[0].status,'financiado')
assert.deepEqual(loan.repayment_schedule,makeSchedule(10000,12,12,'mensual','2025-01-31'))
assert.equal(loan.repayment_schedule[0].due,'2025-02-28')
console.log('PASS contract creation assigns vehicle atomically and matches client schedule')
await assert.rejects(db.query('select tf_save_financing($1::jsonb)',[JSON.stringify(record)]),/activo/)
assert.equal((await db.query('select count(*) from financings')).rows[0].count,1)
console.log('PASS duplicate vehicle financing rolls back')
for(const frequency of ['mensual','semanal','bisemanal'])for(const rate of [0,7.99,12,100])for(const principal of [0.01,100,12345.67]){
 const js=makeSchedule(principal,rate,7,frequency,'2024-01-31')
 const sql=(await db.query('select tf_schedule($1,$2,$3,$4,$5) s',[principal,rate,7,frequency,'2024-01-31'])).rows[0].s
 assert.deepEqual(sql,js,`${frequency} ${rate} ${principal}`)
 assert.equal(Math.round(js.reduce((s,r)=>s+r.principal,0)*100),Math.round(principal*100))
}
console.log('PASS 36 schedules: zero interest, high interest, tiny amounts, leap year, every frequency')
const pay=async(amount,date='2025-02-28')=>db.query('select tf_register_payment($1::jsonb)',[JSON.stringify({financing_id:id,amount,paid_at:date,method:'efectivo'})])
await pay(500)
const payments=(await db.query('select * from payments')).rows.map(p=>({...p,paid_at:p.paid_at instanceof Date?p.paid_at.toISOString().slice(0,10):p.paid_at}))
const a=account(loan,payments,'2025-03-01')
assert.equal(Math.round(a.balance*100),Math.round(a.total*100)-50000)
assert.equal(a.daysLate,1);assert.equal(a.rows[0].paid,500)
await assert.rejects(pay(a.balance+1),/supera/)
await assert.rejects(pay(1,'2099-01-01'),/Fecha/)
await assert.rejects(pay(1,'2024-01-01'),/Fecha/)
await assert.rejects(db.query('select tf_save_financing($1::jsonb,$2)',[JSON.stringify(record),id]),/tiene pagos/)
assert.equal((await db.query('select count(*) from payments')).rows[0].count,1)
console.log('PASS partial payment, overdue allocation, overpayment/date/contract-edit guards')
await pay(a.balance)
assert.equal((await getLoan()).status,'pagado')
assert.equal((await db.query('select status from vehicles where id=$1',[vehicle])).rows[0].status,'vendido')
await assert.rejects(pay(1),/no está activo/)
await db.exec("set tf.admin='no'")
await assert.rejects(db.query('select tf_save_financing($1::jsonb)',[JSON.stringify(record)]),/administrativo/)
console.log('PASS payoff closes contract and sells vehicle; unauthorized writes denied')
const old={...loan,terms_version:1,repayment_schedule:null,principal:100,term_months:2,start_date:'2025-01-01'}
assert.equal(account(old,[{amount:10,paid_at:'2025-01-10',payment_status:'pendiente'}],'2025-04-01').balance,100)
assert.equal(account(old,[{amount:10,paid_at:'2025-01-10',payment_status:'pagado'}],'2025-04-01').balance,90)
assert.equal(dueDate('2024-01-31','mensual',1),'2024-02-29')
console.log('PASS legacy principal preserved, pending payments excluded, month-end dates')
await db.close()

