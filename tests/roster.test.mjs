import test from "node:test";
import assert from "node:assert/strict";
import { initial, changeRoster } from "../src/domain.ts";

const person = { id: "a", name: "가상 직원", role: "staff", quota: 8 };
const next = { ...person, id: "b" };
const plan = {
  ...initial("2027-01", [{ ...person, quota: 6 }]),
  min: 3,
  mandatory: [2],
};
test("신규 등록과 차단은 대상만 변경하고 월별 입력을 보존", () => {
  const added = changeRoster(plan, next, "add");
  assert.deepEqual(added, { ...plan, staff: [...plan.staff, next] });
  assert.deepEqual(changeRoster(added, next, "block"), plan);
});
test("재발급은 월별 참여 제외와 수정한 휴무를 보존", () => {
  assert.equal(changeRoster(plan, person, "add"), plan);
  assert.equal(changeRoster(plan, next, "reissue"), plan);
});
test("잠긴 월은 변경하지 않음", () => {
  for (const phase of ["open", "closed", "draft", "published"]) {
    const locked = { ...plan, phase };
    assert.equal(changeRoster(locked, next, "add"), locked);
    assert.equal(changeRoster(locked, person, "block"), locked);
  }
});
