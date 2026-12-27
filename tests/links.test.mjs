import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("직원 링크 수명과 권한", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select current_setting('app.me')::uuid$$",
    );
    for (const file of ["001", "002", "003"])
      await db.exec(readFileSync("supabase/" + file + ".sql", "utf8"));
    const q = async (sql, ...args) => (await db.query(sql, args)).rows[0]?.v;
    const admin =
      "set role authenticated;set app.me='10000000-0000-0000-0000-000000000001'";
    await db.exec(
      "insert into auth.users values('10000000-0000-0000-0000-000000000001','a@example.org',now());insert into enrollments values('a@example.org','원장','manager',4,true);" +
        admin,
    );
    assert.equal(await q("select claim_membership() v"), true);
    const issue = (id) =>
      q("select issue_staff_link($1,'유나','staff',8) v", id);
    const redeem = (t) => q("select redeem_staff_link($1) v", t);
    const read = (t) => q("select staff_calendar_read('2027-01',$1) v", t);
    const a = await issue(null),
      b = await issue(null);
    await db.exec(
      "reset role;set role anon;set app.me='10000000-0000-0000-0000-000000000002'",
    );
    await assert.rejects(issue(null));
    await assert.rejects(q("select * from public.staff_access"));
    await assert.rejects(q("select haru_private.read_as($1,'2027-01')", a.id));
    const t = await redeem(a.token);
    await assert.rejects(redeem(a.token));
    await assert.rejects(read(a.token));
    assert.equal((await read(t)).me, a.id);
    await db.exec("reset role");
    await db.query(
      `insert into plans values('2027-01',1,jsonb_build_object('staff',$1::jsonb,'requests',$2::jsonb,'phase','open','start','2000-01-01','end','2100-01-01','off',jsonb_build_object('secret',1)))`,
      [
        JSON.stringify([{ id: a.id }, { id: b.id }]),
        JSON.stringify({
          [b.id]: { dates: [2], notes: { 2: "secret" }, pref: [3] },
        }),
      ],
    );
    await db.exec("set role anon");
    await q(
      `select staff_request('2027-01',1,'{"dates":[1],"notes":{},"pref":[]}', $1)`,
      t,
    );
    const p = (await read(t)).plan;
    assert.deepEqual(p.requests[a.id].dates, [1]);
    assert.deepEqual(p.requests[b.id].notes, {});
    assert.deepEqual(p.off, {});
    await db.exec("set role authenticated");
    await assert.rejects(q("select calendar_read('2027-01')"));
    await db.exec(admin);
    const c = await issue(a.id);
    await assert.rejects(read(t));
    const u = await redeem(c.token);
    await q("select disable_staff($1)", a.id);
    await assert.rejects(read(u));
    assert.ok(
      !(await q("select calendar_read('2027-02') v")).team.some(
        (x) => x.id === a.id,
      ),
    );
    await db.exec("reset role;update staff_access set link_until=now()");
    await assert.rejects(redeem(b.token));
    const d = await issue(b.id),
      s = await redeem(d.token);
    await q("select staff_logout($1)", s);
    await assert.rejects(read(s));
  } finally {
    await db.close();
  }
});
