import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sample } from "../src/domain.ts";
import { example } from "../src/example.ts";
test("DB 역할, 사유 비공개, 버전 잠금, 초안과 공개 검증", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select current_setting('app.me')::uuid$$",
    );
    await db.exec(readFileSync("supabase/001.sql", "utf8"));
    const x = sample();
    x.start = "2020-01-01";
    x.end = "2035-01-01";
    x.requests = {};
    const off = {};
    for (const [i, e] of x.staff.entries()) {
      const id = "10000000-0000-0000-0000-00000000000" + i;
      off[id] = example.off[e.id];
      e.id = id;
      await db.query("insert into auth.users values ($1)", [id]);
      await db.query("insert into team values($1,$2,$3,$4,$5)", [
        id,
        e.name,
        i === 0,
        e.role,
        e.quota,
      ]);
    }
    const as = (i) =>
      db.exec("set role authenticated;set app.me='" + x.staff[i].id + "'");
    const read = async () =>
      (await db.query("select calendar_read('2026-12') as result")).rows[0]
        .result.plan;
    const save = (v, a, b = {}) =>
      db.query("select calendar_save('2026-12',$1,$2,$3::jsonb)", [
        v,
        a,
        JSON.stringify(b),
      ]);
    await as(0);
    await save(0, "open", x);
    await as(1);
    await assert.rejects(db.query("select * from plans"));
    await assert.rejects(save(1, "close"));
    await save(1, "request", {
      dates: [5],
      pref: [1],
      notes: { 5: "private" },
    });
    await as(2);
    assert(!JSON.stringify(await read()).includes("private"));
    await as(0);
    assert(JSON.stringify(await read()).includes("private"));
    await assert.rejects(save(1, "close"));
    await save(2, "close");
    await save(3, "draft", {});
    await assert.rejects(save(4, "publish"));
    await save(4, "draft", off);
    await as(2);
    assert.deepEqual((await read()).off, {});
    await as(0);
    await save(5, "publish");
    await as(2);
    assert.deepEqual((await read()).off, off);
  } finally {
    await db.close();
  }
});
