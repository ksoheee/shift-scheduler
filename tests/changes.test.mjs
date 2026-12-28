import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { change, fixedDays, initial, reachable } from "../src/domain.ts";

test("고정 휴무는 관리자가 확정하고 직원이 표시한 날만 적용한다", () => {
  const staff = ["A", "B", "C"].map((id) => ({
    id,
    name: id,
    role: "staff",
    quota: 8,
  }));
  const x = {
    ...initial("2027-01", staff),
    phase: "closed",
    min: 2,
    mandatory: [9],
    requests: {
      A: { dates: [1, 5, 9], pref: [], notes: {}, must: [1, 9] },
      B: { dates: [1], pref: [], notes: {}, must: [1] },
    },
    fixed: { A: [1, 5, 9], B: [1] },
  };
  assert.deepEqual(fixedDays(x, "A"), [1]);
  assert.equal(reachable(x, 1), 1);
  assert.equal(reachable(x, 2), 2);
  assert.equal(reachable(x, 9), 3);
  assert.throws(
    () => change(x, "A", "fix", { employee: "A", day: 5, on: true }, ""),
    /표시한 날만/,
  );
});

test("DB의 고정, 인원 부족 공개, 교환, 긴급 수정", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default now());create function auth.uid() returns uuid language sql as $$select current_setting('app.me')::uuid$$",
    );
    for (const file of readdirSync("supabase").sort())
      await db.exec(readFileSync("supabase/" + file, "utf8"));
    const q = async (sql, ...args) => (await db.query(sql, args)).rows[0]?.v;
    const op = "10000000-0000-0000-0000-000000000001",
      boss = "10000000-0000-0000-0000-000000000002";
    await db.exec(
      `insert into auth.users values('${op}','op@example.org',now()),('${boss}','boss@example.org',now());insert into team(id,name,role,quota,admin,operator) values('${op}','운영','manager',4,true,true),('${boss}','점장','manager',2,true,false);set role authenticated;set app.me='${boss}'`,
    );
    const join = async (name) => {
      const link = await q(
        "select issue_staff_link(null,$1,'staff',2) v",
        name,
      );
      return {
        id: link.id,
        session: await q("select redeem_staff_link($1) v", link.token),
      };
    };
    const a = await join("가"),
      b = await join("나"),
      c = await join("다");
    // 마감 전후를 모두 볼 수 있게 두 달 뒤를 쓴다.
    const m = await q(
      "select to_char((now() at time zone 'Asia/Seoul')+interval '2 months','YYYY-MM') v",
    );
    const read = async (who) =>
      who
        ? (await q("select staff_calendar_read($1,$2) v", m, who.session)).plan
        : (await q("select calendar_read($1) v", m)).plan;
    const save = async (action, data = {}, version) =>
      q(
        "select calendar_save($1,$2,$3,$4)",
        m,
        version ?? (await read())?.version ?? 0,
        action,
        JSON.stringify(data),
      );
    const request = async (who, data) =>
      q(
        "select staff_request($1,$2,$3,$4)",
        m,
        (await read(who)).version,
        JSON.stringify({ pref: [], notes: {}, ...data }),
        who.session,
      );
    const swap = (who, data) =>
      q("select staff_swap($1,$2,$3)", m, JSON.stringify(data), who.session);
    const conditions = {
      start: "2000-01-01",
      end: "2100-01-01",
      min: 3,
      overrides: {},
      mandatory: [20],
      swapDays: 3,
    };
    await save("open", {
      ...conditions,
      staff: [
        { id: boss, name: "점장", role: "manager", quota: 2 },
        ...[a, b, c].map((s) => ({
          id: s.id,
          name: "직원",
          role: "staff",
          quota: 2,
        })),
      ],
    });

    // 표시는 신청한 날에만, 고정은 관리자만 할 수 있다.
    await assert.rejects(
      request(a, { dates: [1], must: [2] }),
      /invalid request/,
    );
    await request(a, { dates: [1, 5], must: [1], notes: { 1: "비밀" } });
    await request(b, { dates: [1], must: [1] });
    const fix = (who, day, on = true) =>
      save("fix", { employee: who.id, day, on });
    await assert.rejects(fix(a, 5), /표시한 날만/);
    await fix(a, 1);
    await fix(b, 1);
    await fix(b, 1, false);
    await fix(b, 1);
    assert.deepEqual((await read()).fixed, { [a.id]: [1], [b.id]: [1] });
    assert.deepEqual((await read(a)).fixed, { [a.id]: [1] });
    assert.equal((await read(b)).requests[a.id].must, undefined);
    await assert.rejects(
      save("fix", { employee: a.id, day: 1 }, 1),
      /다른 변경/,
    );
    await assert.rejects(
      save("conditions", { ...conditions, swapDays: 0 }),
      /근무 조건/,
    );

    // 인원이 부족하면 사유를 적어야 공개된다. 휴무 횟수는 계속 지킨다.
    await save("close");
    const off = {
      [boss]: [10, 11],
      [a.id]: [1, 12],
      [b.id]: [1, 25],
      [c.id]: [13, 26],
    };
    await save("draft", { ...off, [c.id]: [13] });
    await assert.rejects(save("publish", { reason: "사유" }), /월 휴무 불일치/);
    await save("draft", off);
    await assert.rejects(save("publish"), /1일 인원이 부족/);
    await assert.rejects(save("publish", { reason: " " }), /1일 인원이 부족/);
    await assert.rejects(
      swap(a, { to: b.id, give: 12, take: 25 }),
      /확정한 뒤/,
    );
    await save("publish", { reason: "고정 휴무가 겹침" });
    assert.equal((await read()).exception, "고정 휴무가 겹침");
    assert.equal((await read(a)).exception, undefined);
    await assert.rejects(fix(a, 1, false), /공개한 근무표/);

    // 교환: 본인 휴무일만, 상대가 일하는 날만, 한 번만 요청한다.
    await assert.rejects(swap(a, { to: b.id, give: 1, take: 25 }), /다시 확인/);
    await assert.rejects(swap(a, { to: b.id, give: 9, take: 25 }), /다시 확인/);
    await assert.rejects(swap(a, { to: a.id, give: 12, take: 1 }), /다시 확인/);
    await assert.rejects(swap(a, { to: b.id }), /다시 확인/);
    await swap(a, { to: b.id, give: 12, take: 25, memo: "가족 행사" });
    await assert.rejects(
      swap(a, { to: b.id, give: 12, take: 25 }),
      /이미 교환을 요청/,
    );
    assert.deepEqual((await read()).off, off);
    const [wait] = (await read()).swaps;
    assert.equal((await read(b)).swaps[0].memo, "가족 행사");
    assert.deepEqual((await read(c)).swaps, []);
    assert.deepEqual((await q("select calendar_read($1) v", m)).waiting, {
      [m]: 1,
    });
    await assert.rejects(
      save("decide", { id: wait.id, ok: false, reason: "" }),
      /반려 사유/,
    );
    await save("decide", { id: wait.id, ok: true });
    await assert.rejects(
      save("decide", { id: wait.id, ok: true }),
      /이미 처리/,
    );
    let now = await read();
    assert.deepEqual(now.off[a.id], [1, 25]);
    assert.deepEqual(now.off[b.id], [1, 12]);
    assert.deepEqual((await q("select calendar_read($1) v", m)).waiting, {});

    // 근무표가 그사이 바뀌면 승인되지 않고 반려만 된다.
    await swap(a, { to: c.id, give: 25, take: 26 });
    const stale = (await read()).swaps[1].id;
    const urgent = (data) => save("urgent", data);
    await assert.rejects(
      urgent({ day: 8, absent: c.id, reason: "" }),
      /변경 사유/,
    );
    await assert.rejects(urgent({ day: 8, reason: "x" }), /다시 확인/);
    await assert.rejects(
      urgent({ day: 8, absent: op, reason: "x" }),
      /다시 확인/,
    );
    await assert.rejects(
      urgent({ day: 8, cover: c.id, reason: "x" }),
      /다시 확인/,
    );
    await urgent({ day: 25, absent: c.id, charged: false, reason: "독감" });
    await assert.rejects(
      save("decide", { id: stale, ok: true }),
      /승인할 수 없습니다/,
    );
    await save("decide", { id: stale, ok: false, reason: "인원 문제" });
    assert.equal((await read(a)).swaps[1].reason, "인원 문제");

    // 결근은 월 휴무와 따로 기록하고, 다른 직원에게는 휴무로만 보인다.
    now = await read();
    assert.deepEqual(now.absent, { [c.id]: [25] });
    assert.deepEqual(now.off[c.id], [13, 26]);
    assert.deepEqual((await read(a)).off[c.id], [13, 26, 25]);
    assert.deepEqual((await read(a)).absent, { [a.id]: [] });
    assert.deepEqual((await read(a)).changes, []);
    const [mine] = (await read(c)).changes;
    assert.equal(mine.charged, false);
    assert.equal(mine.reason, undefined);
    assert(!JSON.stringify(await read(a)).includes("독감"));

    // 차감하는 결근과 대체 근무, 되돌리기
    await urgent({
      day: 12,
      absent: c.id,
      charged: true,
      cover: b.id,
      reason: "사정",
    });
    now = await read();
    assert.deepEqual(now.off[c.id], [12, 13, 26]);
    assert.deepEqual(now.off[b.id], [1]);
    assert.equal((await read(b)).changes[0].charged, undefined);
    await urgent({ day: 25, cover: c.id, reason: "출근함" });
    assert.deepEqual((await read()).absent[c.id], []);

    // 운영자는 사유와 메모를 받지 않는다.
    await db.exec(`set app.me='${op}'`);
    const seen = JSON.stringify(await read());
    for (const text of ["비밀", "가족 행사", "독감", "사정"])
      assert(!seen.includes(text), text);
    await db.exec(`set app.me='${boss}'`);

    // 마감이 지난 날은 교환을 요청할 수 없다.
    await db.exec("reset role");
    const near = await q(
      "select to_char(now() at time zone 'Asia/Seoul','YYYY-MM') v",
    );
    await db.query(
      "insert into plans select $2,1,body||jsonb_build_object('month',$2::text,'off',jsonb_build_object($3::text,'[1]'::jsonb,$4::text,'[2]'::jsonb)) from plans where month=$1",
      [m, near, a.id, b.id],
    );
    await db.exec("set role anon");
    await assert.rejects(
      q(
        "select staff_swap($1,$2,$3)",
        near,
        JSON.stringify({ to: b.id, give: 1, take: 2 }),
        a.session,
      ),
      /마감이 지났습니다/,
    );
    await assert.rejects(swap({ session: "x" }, {}), /직원 연결이 종료/);
    await assert.rejects(save("urgent", {}, 1), /permission denied/);
    await assert.rejects(
      db.query("select haru_private.change_as($1,$2,1,'urgent','{}')", [
        boss,
        m,
      ]),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
