import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crowded } from "../src/example.ts";
import { crowdedDays, sample } from "../src/domain.ts";
test("근무 조건 변경과 신청 기록 보호", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select current_setting('app.me')::uuid$$",
    );
    for (const file of ["001", "002", "003", "004", "005", "006", "007"])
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
    const t = await redeem(a.token);
    const boss = "10000000-0000-0000-0000-000000000001";
    const plan = {
      staff: [
        { id: boss, role: "manager", quota: 0 },
        { id: a.id, role: "staff", quota: 2 },
        { id: b.id, role: "staff", quota: 4 },
      ],
      start: "2000-01-01",
      end: "2100-01-01",
      min: 1,
      overrides: {},
      mandatory: [],
    };
    const save = (v, act, data) =>
      q(
        "select calendar_save('2027-01',$1,$2,$3)",
        v,
        act,
        JSON.stringify(data),
      );
    const request = (v, dates, notes = {}) =>
      q(
        "select staff_request('2027-01',$1,$2,$3)",
        v,
        JSON.stringify({ dates, notes, pref: [] }),
        t,
      );
    await save(0, "open", plan);
    await assert.rejects(request(1, [1, 2, 3]));
    await request(1, [9], { 9: "test" });
    const changed = { ...plan, mandatory: [9, 10], requests: {}, staff: [] };
    // 최소 1명, 직원 3명이라 한 명 신청은 몰림이 아니다.
    assert.deepEqual((await read(t)).plan.crowded, []);
    await save(2, "conditions", changed);
    const p = (await read(t)).plan;
    assert.equal(p.min, undefined);
    assert.equal(p.overrides, undefined);
    assert.equal(p.staff.find((e) => e.id === b.id).quota, undefined);
    assert.equal(p.staff.find((e) => e.id === a.id).quota, 2);
    assert.deepEqual(p.requests[a.id].dates, [9]);
    // 전원 출근일이 된 9일은 신청 한 건도 초과다. 최소 인원은 보내지 않는다.
    assert.deepEqual(p.crowded, [9]);
    await assert.rejects(request(3, [10]));
    await request(3, [12]);
    const after = (await read(t)).plan.requests[a.id];
    assert.deepEqual(
      [...after.dates].sort((a, b) => a - b),
      [9, 12],
    );
    assert.equal(after.notes[9], "test");
    await assert.rejects(save(3, "conditions", plan));
    await save(4, "close", {});
    await save(5, "conditions", plan);
    await save(6, "draft", {});
    await assert.rejects(save(7, "conditions", plan));
    await db.exec(
      'reset role;update plans set body=body||\'{"phase":"open","end":"2001-01-01"}\'::jsonb',
    );
    assert.equal((await read(t)).plan.phase, "closed");
    await assert.rejects(request(7, [2]));
    await save(7, "draft", {});
    // 화면 계산과 같은 규칙인지, 공개 뒤에는 빠지는지 확인한다.
    await db.exec("reset role");
    const x = sample();
    Object.assign(x, { requests: crowded, overrides: { 2: 3 }, min: 5 });
    x.month = "2027-01";
    assert.deepEqual(
      await q("select haru_private.crowded_days($1) v", JSON.stringify(x)),
      crowdedDays(x),
    );
    await db.exec(
      'update plans set body=body||\'{"phase":"published"}\'::jsonb;' + admin,
    );
    assert.equal((await read(t)).plan.crowded, undefined);
  } finally {
    await db.close();
  }
});
