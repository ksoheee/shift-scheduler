import type { LinearExprLike } from "cp-sat-wasm";
type Employee = { id: string; role: string; off?: number; weekly?: number };
type Input = {
  employees: Employee[];
  daily_requirements: Record<string, number>;
  mandatory_work_dates: string[];
  preferred_weekdays: Record<string, number[]>;
  day_off_requests: { id: string; date: string }[];
  fixed_days_off: { id: string; date: string }[];
};
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}
async function optimize(x: Input, seed: number) {
  const url = "/solver/browser/cp-sat.js";
  const { CpModel, CpSat, sum, term }: typeof import("cp-sat-wasm") =
    await import(/* @vite-ignore */ url);
  const end = performance.now() + 10000;
  const days = Object.keys(x.daily_requirements).sort(),
    D = days.length,
    E = x.employees;
  const weekday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay() || 7;
  const weeks: string[][] = [];
  for (const d of days) {
    if (!weeks.length || weekday(d) == 1) weeks.push([]);
    weeks.at(-1)!.push(d);
  }
  const m = new CpModel();
  const a = Object.fromEntries(
    E.map((e) => [
      e.id,
      Object.fromEntries(days.map((d) => [d, m.newBoolVar()])),
    ]),
  );
  for (const d of days) {
    const cap = x.mandatory_work_dates.includes(d)
      ? 0
      : E.length - x.daily_requirements[d];
    m.addLinearConstraint(sum(E.map((e) => a[e.id][d])), 0, cap);
  }
  for (const f of x.fixed_days_off) m.addEquality(a[f.id][f.date], 1);
  const dev: LinearExprLike[] = [],
    pref: LinearExprLike[] = [],
    req: LinearExprLike[][] = [];
  for (const e of E) {
    const v = a[e.id],
      q = e.off;
    if (q !== undefined) m.addEquality(sum(Object.values(v)), q);
    for (const w of weeks) {
      const n = sum(w.map((d) => v[d]));
      if (q === undefined) {
        m.addEquality(n, w.length - Math.round((w.length * e.weekly!) / 7));
        continue;
      }
      const t = q * w.length,
        r = t % D,
        k = Math.floor(t / D),
        z = m.newIntVar(0, 7 * D);
      for (const [s, b] of [
        [D, -t],
        [-D, t],
        [D - 2 * r, r - (D - 2 * r) * k],
      ]) {
        m.addLinearConstraint(sum([z, term(n, -s)]), b, 14 * D);
      }
      dev.push(z);
    }
    for (const d of days)
      if (x.preferred_weekdays[e.id]?.includes(weekday(d))) pref.push(v[d]);
    const ds = [
      ...new Set(
        x.day_off_requests.filter((r) => r.id === e.id).map((r) => r.date),
      ),
    ].sort();
    if (ds.length) req.push(ds.map((d) => v[d]));
  }
  // 신청 날짜를 먼저 넣고 남은 휴무를 주마다 고르게 나눈다.
  const goals: LinearExprLike[] = [];
  if (req.length) {
    goals.push(term(sum(req.flat()), -1));
    const scale = req.reduce((s, g) => (s / gcd(s, g.length)) * g.length, 1);
    const floor = m.newIntVar(0, scale);
    for (const g of req)
      m.addLinearConstraint(
        sum([floor, term(sum(g), -scale / g.length)]),
        -scale,
        0,
      );
    goals.push(term(floor, -1));
  }
  goals.push(sum(dev));
  if (pref.length) goals.push(term(sum(pref), -1));
  let rows,
    stages = 0;
  for (const g of goals) {
    const ms = end - performance.now();
    if (ms <= 0) return { state: "TIMEOUT", rows, stages };
    m.minimize(g);
    const sol = await CpSat.solve(m, {
      executor: "direct",
      maxTimeInSeconds: ms / 1000,
      numWorkers: 1,
      randomSeed: seed,
    });
    const state = sol.statusName();
    if (!["OPTIMAL", "FEASIBLE"].includes(state))
      return { state, stages, rows };
    rows = E.flatMap((e) =>
      days.map((date) => ({
        id: e.id,
        date,
        work: !Number(sol.value(a[e.id][date])),
      })),
    );
    if (state !== "OPTIMAL") return { state, stages, rows };
    stages++;
    m.addEquality(g, Math.round(sol.objectiveValue!));
  }
  return { rows, state: "OPTIMAL", stages };
}
self.onmessage = async ({ data }) => {
  try {
    const start = performance.now();
    const result = await optimize(data.x, data.seed);
    self.postMessage({ ...result, ms: performance.now() - start });
  } catch (e) {
    self.postMessage({ error: String(e), stack: (e as Error).stack });
  }
};
