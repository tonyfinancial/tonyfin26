import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
const db=new PGlite()
try{
 await db.exec(`create role anon; create role authenticated;
 create table financings(id uuid primary key,status text,terms_version int,repayment_schedule jsonb);
 create table payments(id uuid primary key,financing_id uuid,amount numeric,paid_at date,payment_status text);
 create function tf_owner_admin() returns boolean language sql as $$ select current_setting('test.owner',true)='yes' $$;
 grant select on financings,payments to authenticated; grant execute on function tf_owner_admin() to authenticated;`)
 await db.exec(await readFile(new URL('../supabase/20261127_notice_snapshot.sql',import.meta.url),'utf8'))
 await db.exec(`insert into financings values ('00000000-0000-0000-0000-000000000001','activo',2,'[{"due":"2026-01-01","amount":100}]'),('00000000-0000-0000-0000-000000000002','pagado',2,'[]');
 insert into payments values('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',30,'2026-01-02','pagado');`)
 assert.equal((await db.query("select has_function_privilege('anon','public.tf_notice_snapshot()','execute') allowed")).rows[0].allowed,false)
 await db.exec("set role authenticated; set test.owner='no'")
 await assert.rejects(db.query('select tf_notice_snapshot()'),/Acceso denegado/)
 await db.exec("set test.owner='yes'")
 const result=(await db.query('select tf_notice_snapshot() data')).rows[0].data
 assert.equal(result.financings.length,1);assert.equal(result.payments.length,1);assert.equal(Number(result.payments[0].amount),30)
 console.log('PASS: instantánea de solo lectura y control de administrador')
}finally{await db.close()}
