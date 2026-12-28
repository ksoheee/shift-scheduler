import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
test("처음 만든 관리자는 운영자가 되고 관리자를 초대한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default clock_timestamp());create function auth.uid() returns uuid language sql as $$select current_setting('app.me')::uuid$$",
    );
    const files = readdirSync("supabase").sort();
    const run = (file) => db.exec(readFileSync("supabase/" + file, "utf8"));
    for (const file of files.filter((f) => f < "008")) await run(file);
    const id = (n) => "10000000-0000-0000-0000-00000000000" + n;
    const as = (n, role = "authenticated") =>
      db.exec(`reset role;set app.me='${id(n)}';set role ${role}`);
    const q = async (sql, ...args) => (await db.query(sql, args)).rows[0]?.v;
    // 이미 쓰고 있는 DB: 운영자가 먼저, 다른 관리자가 나중에 만든 계정이다.
    await db.exec(
      `insert into auth.users values('${id(1)}','op@example.org',now(),'2026-01-01'),('${id(2)}','old@example.org',now(),'2026-02-01'),('${id(3)}','new@example.org',null,'2026-03-01'),('${id(4)}','other@example.org',now(),'2026-03-02');
       insert into team(id,name,role,quota,admin) values('${id(2)}','기존 관리자','manager',4,true),('${id(1)}','운영','manager',4,true)`,
    );
    await run("008.sql");

    const read = () => q("select calendar_read('2027-01') v");
    await as(1);
    const staff = await q("select add_staff('직원','staff',8) v");
    const first = await read();
    assert.equal(first.operator, true);
    assert.deepEqual(first.team.map((p) => p.name).sort(), [
      "기존 관리자",
      "직원",
    ]);
    assert.deepEqual(Object.keys(first.team[0]).sort(), [
      "id",
      "name",
      "quota",
      "role",
    ]);

    // 휴무 사유는 관리자에게만 보낸다.
    await db.exec("reset role");
    await db.query("insert into plans values('2027-01',1,$1)", [
      JSON.stringify({
        phase: "closed",
        staff: [{ id: staff, role: "staff", quota: 8 }],
        requests: { [staff]: { dates: [3], pref: [5], notes: { 3: "비밀" } } },
      }),
    ]);
    await as(1);
    assert.deepEqual((await read()).plan.requests[staff], {
      dates: [3],
      pref: [5],
      notes: {},
    });
    await as(2);
    const seen = await read();
    assert.equal(seen.operator, false);
    assert.equal(seen.plan.requests[staff].notes[3], "비밀");

    // 초대는 운영자만 할 수 있다.
    const invite = (mail, name = "점장", target = 4) =>
      q("select invite_admin($1,$2,'manager',$3) v", mail, name, target);
    const list = () => q("select admin_list() v");
    const cancel = (mail) => q("select cancel_admin_invite($1) v", mail);
    await assert.rejects(invite("new@example.org"), /운영자 전용/);
    await assert.rejects(list(), /운영자 전용/);
    await assert.rejects(cancel("new@example.org"), /운영자 전용/);
    await as(1);
    await invite(" New@Example.org ");
    await assert.rejects(invite("new@example.org"), /이미 초대한/);
    await assert.rejects(invite("old@example.org"), /이미 관리자/);
    await assert.rejects(invite("wrong"), /확인하세요/);
    await assert.rejects(invite("x@example.org", " "), /확인하세요/);
    await assert.rejects(invite("x@example.org", "점장", 32), /확인하세요/);
    await assert.rejects(invite("x@example.org", null), /확인하세요/);
    assert.deepEqual(
      (await list()).map((a) => [a.email, a.joined]),
      [
        ["new@example.org", false],
        ["old@example.org", true],
      ],
    );

    // 메일 인증 전이거나 초대하지 않은 계정은 관리자가 되지 않는다.
    const claim = () => q("select claim_membership() v");
    await as(3);
    assert.equal(await claim(), false);
    await as(4);
    assert.equal(await claim(), false);
    await assert.rejects(read(), /관리자 전용/);
    await db.exec(
      `reset role;update auth.users set email_confirmed_at=now() where id='${id(3)}'`,
    );
    await as(3);
    assert.equal(await claim(), true);
    const joined = await read();
    assert.equal(joined.operator, false);
    assert(joined.team.some((p) => p.id === id(3)));
    assert(!joined.team.some((p) => p.id === id(1)));

    // 취소한 초대로는 가입할 수 없다.
    await as(1);
    await invite("other@example.org");
    await cancel("other@example.org");
    await assert.rejects(cancel("new@example.org"), /이미 가입했거나/);
    await as(4);
    assert.equal(await claim(), false);
    await as(4, "anon");
    await assert.rejects(invite("a@b.co"), /permission denied/);
    await assert.rejects(list(), /permission denied/);
  } finally {
    await db.close();
  }
});
test("새 DB에서는 처음 가입한 관리자가 운영자다", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default now());create function auth.uid() returns uuid language sql as $$select '10000000-0000-0000-0000-000000000001'::uuid$$",
    );
    for (const file of readdirSync("supabase").sort())
      await db.exec(readFileSync("supabase/" + file, "utf8"));
    await db.exec(
      "insert into auth.users values(auth.uid(),'a@example.org',now());insert into enrollments values('a@example.org','운영','manager',4,true);set role authenticated;select claim_membership()",
    );
    const { v } = (await db.query("select calendar_read('2027-01') v")).rows[0];
    assert.equal(v.operator, true);
    assert.deepEqual(v.team, []);
  } finally {
    await db.close();
  }
});
