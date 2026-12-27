import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("관리자 사전 등록, 이메일 인증, 일회성 연결, 권한 차단",async()=>{
 const db=new PGlite()
 try {
 await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select current_setting('app.me')::uuid$$")
 for (const file of ["001","002"]) await db.exec(readFileSync("supabase/"+file+".sql","utf8"))
 const ids=[1,2,3,4].map(n=>'10000000-0000-0000-0000-00000000000'+n)
 for(let i=0;i<4;i++)await db.query("insert into auth.users values($1,$2,$3)",[ids[i],["boss@example.org","staff@example.org","other@example.org","nobody@example.org"][i],i===1?null:new Date()])
 await db.exec("insert into public.enrollments(email,name,role,quota,admin) values('boss@example.org','관리자','manager',4,true)")
 const login=i=>db.exec("set role authenticated; set app.me='"+ids[i]+"'")
 const claim=async()=> (await db.query("select claim_membership() as ok")).rows[0].ok
 const add=()=>db.query("select register_employee(' Staff@Example.org ','최유나','manager',6)")
 await login(0); assert.equal(await claim(),true);await add()
 await assert.rejects(add())
 await assert.rejects(db.query("select register_employee('bad@example.org','가','part',8)"))
 await login(2);assert.equal(await claim(),false)
 await assert.rejects(add());await assert.rejects(db.query('select * from enrollments'))
 await login(1);assert.equal(await claim(),false)
 await db.exec("reset role;update auth.users set email_confirmed_at=now() where email='staff@example.org'")
 await login(1);assert.equal(await claim(),true);assert.equal(await claim(),true)
 const {rows}=await db.query("select calendar_read('2026-12') as s")
 assert.equal(rows[0].s.admin,false)
 await assert.rejects(db.query("select list_enrollments()"))
 await login(0);assert.deepEqual((await db.query("select list_enrollments() as pending")).rows[0].pending,[])
 await db.exec("select register_employee('other@example.org','취소','staff',4);select revoke_enrollment('other@example.org')")
 await login(2);assert.equal(await claim(),false)
 await db.exec("set role anon");await assert.rejects(claim())
 }finally{await db.close()}
})
