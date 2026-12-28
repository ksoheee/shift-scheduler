import test from "node:test";
import assert from "node:assert/strict";
import {
  sample,
  issues,
  days,
  weeks,
  supply,
  conflicts,
  solverInput,
} from "../src/domain.ts";
test("경계와 수량", () => {
  const x = sample();
  assert.deepEqual(
    weeks(x.month).map((w) => w.length),
    [6, 7, 7, 7, 4],
  );
  assert.equal(days("2028-02").length, 29);
  assert.equal(supply(x), 16);
  assert.deepEqual(conflicts(x), [25]);
  assert.equal(solverInput(x, true).day_off_requests.length, 0);
  assert.equal(JSON.stringify(solverInput(x, false)).includes("상견례"), false);
});
test("누락과 휴무일 위반", () => {
  let x = sample();
  assert.equal(issues(x, {}).length, 8);
  let off = Object.fromEntries(x.staff.map((e) => [e.id, []]));
  off.A = [31, 31];
  assert.ok(issues(x, off).length > 0);
});
test("총량 부족을 검출하고 매니저가 모두 쉬는 날은 허용", () => {
  const x = sample();
  x.min = 6;
  assert.ok(supply(x) < 0);
  const off = Object.fromEntries(x.staff.map((e) => [e.id, []]));
  off.A = [2];
  off.B = [2];
  assert.ok(!issues(x, off).some((i) => i.startsWith("2일")));
});
