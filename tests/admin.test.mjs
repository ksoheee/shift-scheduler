import test from "node:test";
import assert from "node:assert/strict";
import {
  sample,
  Infeasible,
  workflow,
  preflight,
  checkResult,
} from "../src/domain.ts";
test("신청 기간 경계와 수동 마감, 검토 및 확정 단계", () => {
  const x = {
    ...sample(),
    phase: "open",
    start: "2026-11-05",
    end: "2026-11-10",
  };
  for (const [day, key] of [
    ["04", "ready"],
    ["05", "open"],
    ["10", "open"],
    ["11", "expired"],
  ])
    assert.equal(workflow(x, "2026-11-" + day).key, key);
  for (const phase of ["setup", "closed", "draft", "published"])
    assert.equal(workflow({ ...x, phase }, "2026-11-11").key, phase);
});
test("필요조건과 실제 판정은 별개이며 수량은 독립 계산", () => {
  const r = preflight(sample());
  assert.deepEqual([r.required, r.available, r.margin], [158, 174, 16]);
  assert.equal(r.state, "necessary");
  assert.equal(checkResult(null).state, "feasible");
  assert.equal(checkResult(new Error("timeout")).state, "unknown");
  assert.equal(
    checkResult(new Infeasible("편성 불가. 조건")).state,
    "infeasible",
  );
});
test("총량이 충분해도 날짜별 인원, 짧은 주 전원 출근 충돌 탐지", () => {
  const x = sample();
  x.staff[1].role = "staff";
  x.overrides[1] = 9;
  x.mandatory = [28, 29, 30, 31];
  const r = preflight(x);
  assert(r.margin > 0);
  assert.deepEqual(
    r.checks.map((c) => c.ok),
    [true, false, false],
  );
  assert.equal(r.state, "infeasible");
  const small = { ...sample(), min: 1, mandatory: [] };
  small.staff = [small.staff[0], small.staff[2], small.staff[3]];
  assert.equal(preflight(small).state, "necessary");
  assert.equal(preflight({ ...x, min: 0 }).state, "invalid");
  assert.equal(preflight({ ...x, start: "2030-01-01" }).state, "invalid");
});

test("기본 인원 일괄 적용, 하루 예외와 기본값 복원, 전원 출근 유지", async () => {
  const { dailyChange, baseChange, needed, days } =
    await import("../src/domain.ts");
  const x = { ...sample(), phase: "setup", mandatory: [] };
  const a = { ...x, ...baseChange(5) };
  assert(days(x.month).every((d) => needed(a, d) === 5));
  const b = { ...a, ...dailyChange(a, 9, 6, false) };
  assert.equal(needed(b, 9), 6);
  assert.equal(needed(b, 10), 5);
  assert.deepEqual(dailyChange(b, 9, 5, false).overrides, {});
  const c = { ...b, ...dailyChange(b, 10, 5, true), ...baseChange(4) };
  assert.equal(needed(c, 10), 8);
  assert.equal(needed(c, 9), 4);
  assert.equal(needed({ ...c, ...dailyChange(c, 10, 4, false) }, 10), 4);
});

test("두 시즌 인원 독립 설정 및 조정안 적용", async () => {
  const { seasonChange, suggestMin } = await import("../src/domain.ts");
  let x = { ...sample(), phase: "setup", season: "off", min: 4 };
  x = { ...x, ...seasonChange(x, "peak", 7) };
  assert.equal(x.min, 7);
  assert.equal(suggestMin(x), 5);
  x = { ...x, ...seasonChange(x, "off") };
  assert.equal(x.min, 4);
  assert.equal(seasonChange(x, "peak").min, 7);
  assert.equal(suggestMin(x), null);
});
