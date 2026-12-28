import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
test("처음 만든 관리자는 운영자가 되고, 관리자는 가입 링크로 늘린다", async () => {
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
    for (const file of files.filter((f) => f >= "008")) await run(file);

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

    const status = () => q("select admin_status() v");
    const make = () => q("select create_admin_link() v");
    const cancel = () => q("select cancel_admin_links() v");
    const use = (token, name = "점장") =>
      q("select use_admin_link($1,$2) v", token, name);

    // 관리자가 있으면 운영자는 링크를 만들 수 없다.
    await as(1);
    assert.equal((await status()).can, false);
    await assert.rejects(make(), /관리자가 만들/);
    await assert.rejects(cancel(), /관리자가 취소/);
    await as(2);
    const link = await make();
    assert.match(link, /^[a-f0-9]{64}$/);
    assert.deepEqual(await status(), {
      can: true,
      links: 1,
      admins: [{ id: id(2), name: "기존 관리자", email: "old@example.org" }],
    });
    // 이미 관리자인 사람이 열어도 링크는 남는다.
    await use(link);
    assert.equal((await status()).links, 1);

    // 메일을 인증한 사람만 한 번 쓸 수 있다.
    await as(3);
    await assert.rejects(use(link), /이메일 인증/);
    await db.exec(
      `reset role;update auth.users set email_confirmed_at=now() where id='${id(3)}'`,
    );
    await as(3);
    await assert.rejects(read(), /관리자 전용/);
    await assert.rejects(status(), /관리자 전용/);
    await assert.rejects(make(), /관리자가 만들/);
    await assert.rejects(use("wrong"), /만료된/);
    await assert.rejects(use(null), /만료된/);
    await assert.rejects(use(link, " "), /이름/);
    await use(link, " 새 점장 ");
    const joined = await read();
    assert.equal(joined.operator, false);
    assert.equal(joined.team.find((p) => p.id === id(3)).name, "새 점장");
    assert(!joined.team.some((p) => p.id === id(1)));
    await as(4);
    await assert.rejects(use(link), /만료된/);

    // 새 관리자도 링크를 만든다. 취소하거나 기한이 지난 링크는 쓸 수 없다.
    await as(3);
    const cancelled = await make();
    await cancel();
    const late = await make();
    await db.exec("reset role;update admin_links set expires_at=now()");
    await as(4);
    await assert.rejects(use(cancelled), /만료된/);
    await assert.rejects(use(late), /만료된/);

    // 이메일 사전 등록으로는 더 이상 관리자가 되지 않는다.
    await db.exec(
      "reset role;insert into enrollments values('other@example.org','점장','manager',4,true)",
    );
    await as(4);
    assert.equal(await q("select claim_membership() v"), false);
    await assert.rejects(q("select * from admin_links"), /permission denied/);
    await as(4, "anon");
    for (const call of [status, make, cancel, () => use("x")])
      await assert.rejects(call(), /permission denied/);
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
    // 관리자가 아직 없으면 운영자가 첫 링크를 만든다.
    const made = await db.query("select create_admin_link() v");
    assert.match(made.rows[0].v, /^[a-f0-9]{64}$/);
  } finally {
    await db.close();
  }
});
