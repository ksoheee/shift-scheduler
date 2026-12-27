import test from "node:test";
import assert from "node:assert/strict";
import { sample, requestProgress } from "../src/domain.ts";

test("선호만 제출한 직원과 미신청자를 구분하고 미참여자는 제외", () => {
  const x = sample();
  delete x.requests.H;
  x.requests.other = x.requests.A;
  const result = requestProgress(x);
  assert.equal(result.submitted, 7);
  assert.deepEqual(result.missing, [x.staff[7]]);
  assert.deepEqual(
    result.days.find((d) => d.day === 25),
    { day: 25, count: 4, capacity: 3, excess: 1, manager: false },
  );
});
test("매니저 동시 신청과 전원 출근일 초과를 중복 합산하지 않는다", () => {
  const x = sample();
  x.requests.A.dates = [1, 31];
  x.requests.B.dates = [1, 31];
  const rows = requestProgress(x).days;
  assert.deepEqual(
    rows.find((d) => d.day === 1),
    { day: 1, count: 2, capacity: 3, excess: 1, manager: true },
  );
  assert.equal(rows.find((d) => d.day === 31).excess, 2);
});
