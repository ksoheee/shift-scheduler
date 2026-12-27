export type Person = {
  id: string;
  name: string;
  role: "manager" | "staff" | "part";
  quota: number;
};
export type RequestData = {
  dates: number[];
  pref: number[];
  notes: Record<number, string>;
};
export type Off = Record<string, number[]>;
export type Plan = {
  month: string;
  version: number;
  phase: "setup" | "open" | "closed" | "draft" | "published";
  staff: Person[];
  min: number;
  overrides: Record<number, number>;
  mandatory: number[];
  requests: Record<string, RequestData>;
  off: Off;
  start: string;
  end: string;
};
export const roleNames = { manager: "매니저", staff: "직원", part: "알바" };
export const empty = (): RequestData => ({ dates: [], pref: [], notes: {} });
export const pad = (i: number) => String(i).padStart(2, "0");
export const datestr = (m: string, i: number) => m + "-" + pad(i);
export function days(month: string) {
  let [y, m] = month.split("-").map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => i + 1);
}
export const dow = (m: string, d: number) =>
  new Date(datestr(m, d) + "T00:00:00Z").getUTCDay() || 7;
export function weeks(m: string) {
  let a: number[][] = [];
  for (const d of days(m)) {
    if (!a.length || dow(m, d) == 1) a.push([]);
    a.at(-1)!.push(d);
  }
  return a;
}
export function shift(month: string, k: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7);
}
export type RosterAction = "add" | "block" | "reissue";

export function changeRoster(plan: Plan, person: Person, action: RosterAction): Plan {
  if (plan.phase !== "setup" || action === "reissue") return plan;
  const present = plan.staff.some((p) => p.id === person.id);
  if (present === (action === "add")) return plan;
  const staff = present
    ? plan.staff.filter((p) => p.id !== person.id)
    : [...plan.staff, person];
  return { ...plan, staff };
}

export function initial(month: string, staff: Person[]): Plan {
  return {
    month,
    version: 0,
    phase: "setup",
    staff,
    min: Math.min(5, staff.length),
    overrides: {},
    mandatory: [],
    requests: {},
    off: {},
    start: shift(month, -1) + "-01",
    end: shift(month, -1) + "-05",
  };
}
export function sample() {
  const staff = [
    "강민서",
    "백지훈",
    "최유나",
    "도현우",
    "은서진",
    "표하린",
    "고태윤",
    "한소율",
  ].map((name, i): Person => ({
    id: "ABCDEFGH"[i],
    name,
    role: i < 2 ? "manager" : i < 6 ? "staff" : "part",
    quota: [4, 6, 8, 8, 9, 8, 3, 4][i],
  }));
  const x = initial("2026-12", staff);
  x.phase = "closed";
  x.mandatory = [31];
  staff.forEach(({ id }, i) => {
    let d = [15, 25, 25, 25, 25, 20][i];
    x.requests[id] = {
      dates: d ? [d] : [],
      pref: [
        [1, 2],
        [3, 4],
        [6, 7],
        [2, 3],
        [4, 5],
        [1, 2],
        [6, 7],
        [5, 6],
      ][i],
      notes: d
        ? { [d]: ["병원 진료", "가족 모임", "상견례", "", "여행", "시험"][i] }
        : {},
    };
  });
  return x;
}
export const needed = (x: Plan, d: number) =>
  x.mandatory.includes(d) ? x.staff.length : (x.overrides[d] ?? x.min);
export const quotaOff = (x: Plan, e: Person) =>
  e.role === "part"
    ? weeks(x.month).reduce(
        (a, w) => a + w.length - Math.round((e.quota * w.length) / 7),
        0,
      )
    : e.quota;
export function supply(x: Plan) {
  return (
    days(x.month).reduce((n, d) => n + x.staff.length - needed(x, d), 0) -
    x.staff.reduce((n, e) => n + quotaOff(x, e), 0)
  );
}
export function requestProgress(x: Plan) {
  const missing = x.staff.filter((p) => !x.requests[p.id]);
  const rows = days(x.month).map((day) => {
    const wantsOff = (p: Person) => x.requests[p.id]?.dates.includes(day);
    const count = x.staff.filter(wantsOff).length;
    const capacity = Math.max(0, x.staff.length - Math.max(1, needed(x, day)));
    const managers = x.staff.filter((p) => p.role === "manager");
    const manager = managers.length > 0 && managers.every(wantsOff);
    // One manager staying on duty can also resolve one place over capacity.
    const excess = Math.max(count - capacity, manager ? 1 : 0);
    return { day, count, capacity, excess, manager };
  });
  return { submitted: x.staff.length - missing.length, missing, days: rows.filter((r) => r.count > 0) };
}
export function conflicts(x: Plan) {
  return days(x.month).filter((d) => {
    let on = x.staff.filter((e) => !x.requests[e.id]?.dates.includes(d));
    return on.length < needed(x, d) || !on.some((e) => e.role === "manager");
  });
}
export function issues(x: Plan, off: Off) {
  const ds = days(x.month),
    out: string[] = [];
  if (Object.keys(off).some((id) => !x.staff.some((e) => e.id === id)))
    out.push("미등록 직원");
  for (const e of x.staff) {
    const r = off[e.id];
    if (
      !Array.isArray(r) ||
      new Set(r).size !== r.length ||
      r.some((d) => !ds.includes(d))
    ) {
      out.push(e.name + " 배정 오류");
      continue;
    }
    if (e.role === "part") {
      for (const w of weeks(x.month))
        if (
          w.filter((d) => !r.includes(d)).length !==
          Math.round((e.quota * w.length) / 7)
        )
          out.push(e.name + " " + w[0] + "일 주 출근 횟수");
    } else if (r.length !== e.quota)
      out.push(e.name + " 휴무 " + r.length + "/" + e.quota + "일");
  }
  if (x.staff.some((e) => !Array.isArray(off[e.id]))) return out;
  for (const d of ds) {
    const on = x.staff.filter((e) => !off[e.id].includes(d));
    if (on.length < needed(x, d)) out.push(d + "일 근무 인원 부족");
    if (!on.some((e) => e.role === "manager")) out.push(d + "일 매니저 부재");
  }
  return out;
}
export function solverInput(x: Plan, pre = false) {
  const date = (d: number) => datestr(x.month, d);
  return {
    employees: x.staff.map(({ id, role, quota }) => ({
      id,
      role,
      ...(role === "part" ? { weekly: quota } : { off: quota }),
    })),
    daily_requirements: Object.fromEntries(
      days(x.month).map((d) => [date(d), needed(x, d)]),
    ),
    mandatory_work_dates: x.mandatory.map(date),
    preferred_weekdays: pre
      ? {}
      : Object.fromEntries(
          x.staff.map((e) => [e.id, x.requests[e.id]?.pref || []]),
        ),
    day_off_requests: pre
      ? []
      : x.staff.flatMap((e) =>
          (x.requests[e.id]?.dates || []).map((d) => ({
            id: e.id,
            date: date(d),
          })),
        ),
  };
}
export function solve(x: Plan, pre = false): Promise<Off> {
  return new Promise((resolve, reject) => {
    const margin = supply(x);
    if (!x.staff.some((e) => e.role === "manager"))
      return reject(Error("매니저가 필요합니다."));
    if (margin < 0)
      return reject(
        Error(
          "최소 " +
            -margin +
            "인일 부족합니다. 최소 근무 인원이나 참여 직원을 조정하세요.",
        ),
      );
    const worker = new Worker("/solver/worker.js", { type: "module" });
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const timer = setTimeout(() => {
      stop();
      reject(Error("시간 내에 판정하지 못했습니다. 다시 시도하세요."));
    }, 30000);
    worker.onerror = () => {
      stop();
      reject(Error("계산 모듈을 열 수 없습니다."));
    };
    worker.onmessage = ({ data }) => {
      stop();
      if (!data.rows || (!pre && data.state !== "OPTIMAL"))
        return reject(
          Error(
            data.error ||
              (data.state === "INFEASIBLE"
                ? "편성 불가 · 매니저와 주별 출근 목표, 전원 출근일을 확인하세요."
                : "최적성 미확인 · 다시 시도하세요."),
          ),
        );
      const rows = data.rows as { id: string; date: string; work: boolean }[];
      const index = new Map(rows.map((r) => [r.id + "/" + r.date, r.work]));
      if (
        rows.length !== x.staff.length * days(x.month).length ||
        x.staff.some((e) =>
          days(x.month).some(
            (d) =>
              typeof index.get(e.id + "/" + datestr(x.month, d)) !== "boolean",
          ),
        )
      )
        return reject(Error("배정 누락 또는 중복"));
      const off = Object.fromEntries(
        x.staff.map((e) => [
          e.id,
          days(x.month).filter(
            (d) => !index.get(e.id + "/" + datestr(x.month, d)),
          ),
        ]),
      );
      const violations = issues(x, off);
      if (violations.length) return reject(Error(violations.join(", ")));
      resolve(off);
    };
    worker.postMessage({ x: solverInput(x, pre), seed: 42 });
  });
}
