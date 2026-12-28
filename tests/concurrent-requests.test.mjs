import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
test("같은 버전을 보고 있던 직원들의 신청", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select current_setting('app.me')::uuid$$",
    );
    for (const file of readdirSync("supabase").sort())
      await db.exec(readFileSync("supabase/" + file, "utf8"));
    const q = async (sql, ...args) => (await db.query(sql, args)).rows[0]?.v;
    const boss = "10000000-0000-0000-0000-000000000001";
    await db.exec(
      `insert into auth.users values('${boss}','a@example.org',now());insert into enrollments values('a@example.org','원장','manager',4,true);set role authenticated;set app.me='${boss}'`,
    );
    await q("select claim_membership() v");
    const join = async () => {
      const link = await q("select issue_staff_link(null,'유나','staff',2) v");
      return {
        id: link.id,
        session: await q("select redeem_staff_link($1) v", link.token),
      };
    };
    const a = await join(),
      b = await join();
    const read = async (who) =>
      (await q("select staff_calendar_read('2027-01',$1) v", who.session)).plan;
    const save = (v, action, data = {}) =>
      q(
        "select calendar_save('2027-01',$1,$2,$3)",
        v,
        action,
        JSON.stringify(data),
      );
    const request = (who, v, dates, notes = {}) =>
      q(
        "select staff_request('2027-01',$1,$2,$3)",
        v,
        JSON.stringify({ dates, notes, pref: [] }),
        who.session,
      );
    const plan = {
      staff: [
        { id: boss, role: "manager", quota: 0 },
        { id: a.id, role: "staff", quota: 2 },
        { id: b.id, role: "staff", quota: 2 },
      ],
      start: "2000-01-01",
      end: "2100-01-01",
      min: 1,
      overrides: {},
      mandatory: [],
    };
    await save(0, "open", plan);

    // 둘 다 버전 1을 보고 있었다.
    await request(a, 1, [5], { 5: "비밀" });
    await request(b, 1, [6]);
    assert.deepEqual((await read(a)).requests[a.id].dates, [5]);
    assert.deepEqual((await read(b)).requests[b.id].dates, [6]);
    assert.equal((await read(b)).version, 3);
    assert.deepEqual((await read(b)).requests[a.id], {
      dates: [5],
      notes: {},
      pref: [],
    });

    // 응답을 못 받아 같은 내용을 다시 보내면 받아 준다.
    await request(a, 1, [5], { 5: "비밀" });
    // 같은 직원이 다른 화면에서 고친 신청은 덮어쓰지 않는다.
    await assert.rejects(request(a, 1, [7]), /내 신청이 다른 화면에서/);
    await assert.rejects(request(a, null, [7]), /내 신청이 다른 화면에서/);
    assert.deepEqual((await read(a)).requests[a.id].dates, [5]);
    await request(a, (await read(a)).version, [7]);
    assert.deepEqual((await read(a)).requests[a.id].dates, [7]);

    // 관리자의 오래된 저장은 거절하고, 그사이 바뀐 조건은 신청에 적용한다.
    await assert.rejects(save(1, "close"), /다른 변경이 있습니다/);
    const { version } = await read(b);
    await save(version, "conditions", { ...plan, mandatory: [10] });
    await assert.rejects(request(b, version, [10]), /전원 출근일/);
    await assert.rejects(request(b, version, [1, 2, 3]), /횟수를 초과/);
    await request(b, version, [8]);
    await save(version + 2, "close");
    await assert.rejects(request(b, version + 2, [9]), /신청할 수 없습니다/);
    assert.deepEqual((await read(b)).requests[b.id].dates, [8]);
  } finally {
    await db.close();
  }
});
