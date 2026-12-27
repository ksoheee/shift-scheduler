import test from "node:test";
import assert from "node:assert/strict";
import { sample, monthSteps, monthPage } from "../src/domain.ts";

const today = "2026-11-07";
const at = (phase, start = "2026-11-05") => ({
  ...sample(),
  phase,
  start,
  end: "2026-11-10",
});
const cases = [
  // [단계, 현재 화면, 열 수 있는 화면]
  [at("setup"), 3, [3]],
  [at("open", "2026-11-08"), 3, [3]],
  [at("open"), 1, [3, 1]],
  [at("closed"), 0, [3, 1, 0]],
  [at("draft"), 0, [3, 1, 0]],
  [at("published"), 0, [3, 1, 0]],
];
test("근무표는 현재 단계로 열리고 앞 단계는 잠긴다", () => {
  for (const [plan, current, enabled] of cases) {
    const steps = monthSteps(plan, today);
    assert.deepEqual(
      steps.filter((s) => s.enabled).map((s) => s.page),
      enabled,
      plan.phase,
    );
    assert.equal(monthPage(plan, today), current, plan.phase);
    for (const page of [3, 1, 0])
      assert.equal(
        monthPage(plan, today, page),
        enabled.includes(page) ? page : current,
      );
  }
});
test("신청 기간이 지나면 수동 마감 전이라도 편성 단계다", () => {
  assert.equal(monthPage(at("open"), "2026-11-11"), 0);
});
test("단계 카드에 제출 인원과 완료 상태를 표시한다", () => {
  const plan = at("open");
  delete plan.requests.H;
  const [conditions, requests, schedule] = monthSteps(plan, today);
  assert.equal(conditions.done, true);
  assert.equal(requests.status, "진행 중 · 7/8명 제출");
  assert.equal(schedule.status, "신청 마감 후");
  assert.equal(monthSteps(at("published"), today)[2].done, true);
});
