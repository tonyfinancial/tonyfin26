import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
const db=new PGlite()
try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema cron;create table cron.job(jobname text,active boolean);insert into cron.job values('tf-avisos-atraso-diario',true); create function public.tf_owner_admin() returns boolean language sql as $$ select current_setting('test.owner',true)='yes' $$;`)
 const sql=await readFile(new URL('../supabase/20261127_notice_monitor.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql)
 assert.equal((await db.query("select has_function_privilege('anon','public.tf_notice_monitor()','execute') ok")).rows[0].ok,false)
 await db.exec('set role service_role')
 const id=(await db.query("select public.tf_notice_check_start_source('scheduled') id")).rows[0].id
 await db.query("select public.tf_notice_check_finish($1,'no_overdue')",[id])
 await assert.rejects(db.query("select public.tf_notice_check_finish($1,'sent')",[id]),/cerrada/)
 await db.exec("reset role;set role authenticated;set test.owner='no'")
 await assert.rejects(db.query('select public.tf_notice_monitor()'),/Acceso denegado/)
 await db.exec("set test.owner='yes'")
 const data=(await db.query('select public.tf_notice_monitor() data')).rows[0].data
 assert.equal(data.enabled,true);assert.equal(data.status,'no_overdue');assert.equal(data.missing_today,false)
 console.log('PASS: historial mínimo, errores, estado del programador y permisos')
}finally{await db.close()}
