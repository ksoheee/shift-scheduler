import test from "node:test";
import assert from "node:assert/strict";
import { example, past } from "../src/example.ts";
import { crowdedDays, initial, issues, sample } from "../src/domain.ts";
test("체험용 근무표는 필수 조건을 모두 지킨다", () => {
  const base = sample();
  assert.deepEqual(issues(base, example.off), []);
  assert.deepEqual(crowdedDays({ ...base, ...example }), [1, 19]);
  const missed = Object.entries(example.requests).filter(([id, r]) =>
    r.dates.some((d) => !example.off[id].includes(d)),
  );
  assert.deepEqual(
    missed.map(([id]) => id),
    ["D", "F"],
  );
  assert.deepEqual(
    issues({ ...initial("2026-11", base.staff), ...past }, past.off),
    [],
  );
});
