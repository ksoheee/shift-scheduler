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
  // 직원이 꼭 쉬어야 한다고 표시한 날. 관리자가 확정해야 고정된다.
  must?: number[];
};
export type Off = Record<string, number[]>;
// from의 휴무일 give와 to의 휴무일 take를 맞바꾼다.
export type Swap = {
  id: string;
  from: string;
  to: string;
  give: number;
  take: number;
  memo?: string;
  status: "wait" | "ok" | "no";
  reason?: string;
  at: string;
  done?: string;
};
export type Urgent = {
  at: string;
  day: number;
  absent?: string;
  charged?: boolean;
  cover?: string;
  reason?: string;
};
export type Plan = {
  month: string;
  version: number;
  phase: "setup" | "open" | "closed" | "draft" | "published";
  staff: Person[];
  min: number;
  season?: Season;
  seasonMin?: Partial<Record<Season, number>>;
  overrides: Record<number, number>;
  mandatory: number[];
  requests: Record<string, RequestData>;
  // 직원에게는 최소 인원 대신 계산된 날짜만 온다.
  crowded?: number[];
  off: Off;
  // 관리자가 고정한 휴무일
  fixed?: Off;
  // 월 휴무에서 차감하지 않는 결근
  absent?: Off;
  swaps?: Swap[];
  changes?: Urgent[];
  // 교환은 두 휴무일 중 빠른 날의 며칠 전까지 받는다.
  swapDays?: number;
  // 인원이 부족한 채 공개한 이유
  exception?: string;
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

export function changeRoster(
  plan: Plan,
  person: Person,
  action: RosterAction,
): Plan {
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
export function shortDate(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${m}/${d}(${" 월화수목금토일"[dow(date.slice(0, 7), d)]})`;
}
export const needed = (x: Plan, d: number) =>
  x.mandatory.includes(d) ? x.staff.length : (x.overrides[d] ?? x.min);
export const fixedDays = (x: Plan, id: string) =>
  (x.fixed?.[id] ?? []).filter(
    (d) =>
      x.requests[id]?.dates.includes(d) &&
      x.requests[id].must?.includes(d) &&
      !x.mandatory.includes(d),
  );
// 고정한 휴무가 많은 날은 최소 인원보다 적어도 편성한다.
export const reachable = (x: Plan, d: number) =>
  Math.min(
    needed(x, d),
    x.staff.filter((e) => !fixedDays(x, e.id).includes(d)).length,
  );
export const isAway = (x: Plan, id: string, d: number) =>
  !!x.off[id]?.includes(d) || !!x.absent?.[id]?.includes(d);
export const quotaOff = (x: Plan, e: Person) =>
  e.role === "part"
    ? weeks(x.month).reduce(
        (a, w) => a + w.length - Math.round((e.quota * w.length) / 7),
        0,
      )
    : e.quota;
export function supply(x: Plan, need = needed) {
  return (
    days(x.month).reduce((n, d) => n + x.staff.length - need(x, d), 0) -
    x.staff.reduce((n, e) => n + quotaOff(x, e), 0)
  );
}
export function requestProgress(x: Plan) {
  const missing = x.staff.filter((p) => !x.requests[p.id]);
  const rows = days(x.month).map((day) => {
    const wantsOff = (p: Person) => x.requests[p.id]?.dates.includes(day);
    const count = x.staff.filter(wantsOff).length;
    const capacity = Math.max(0, x.staff.length - Math.max(1, needed(x, day)));
    return { day, count, capacity, excess: Math.max(0, count - capacity) };
  });
  return {
    submitted: x.staff.length - missing.length,
    missing,
    days: rows.filter((r) => r.count > 0),
  };
}
export const crowdedDays = (x: Plan) =>
  x.crowded ??
  requestProgress(x)
    .days.filter((r) => r.excess)
    .map((r) => r.day);
export function conflicts(x: Plan) {
  return days(x.month).filter((d) => {
    let on = x.staff.filter((e) => !x.requests[e.id]?.dates.includes(d));
    return on.length < needed(x, d);
  });
}
export const shortDays = (x: Plan, off: Off, need = needed) =>
  days(x.month).filter(
    (d) =>
      x.staff.filter(
        (e) => !off[e.id]?.includes(d) && !x.absent?.[e.id]?.includes(d),
      ).length < need(x, d),
  );
export function issues(x: Plan, off: Off) {
  const out = quotaIssues(x, off);
  if (x.staff.some((e) => !Array.isArray(off[e.id]))) return out;
  return [...out, ...shortDays(x, off).map((d) => d + "일 근무 인원 부족")];
}
// 사유를 적어도 공개할 수 없는 오류
export function quotaIssues(x: Plan, off: Off) {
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
  return out;
}
export const swapDays = (x: Plan) => x.swapDays ?? 3;
export function swapOpen(x: Plan, d: number, today: string) {
  const last = new Date(datestr(x.month, d) + "T00:00:00Z");
  last.setUTCDate(last.getUTCDate() - swapDays(x));
  return today <= last.toISOString().slice(0, 10);
}
export const swapFits = (
  x: Plan,
  s: Pick<Swap, "from" | "to" | "give" | "take">,
) =>
  s.from !== s.to &&
  s.give !== s.take &&
  !!x.off[s.from]?.includes(s.give) &&
  !!x.off[s.to]?.includes(s.take) &&
  !isAway(x, s.to, s.give) &&
  !isAway(x, s.from, s.take);
const withDay = (a: number[] = [], d: number, on: boolean) =>
  [...a.filter((n) => n !== d), ...(on ? [d] : [])].sort((a, b) => a - b);
export const swapped = (x: Plan, s: Swap): Off => ({
  ...x.off,
  [s.from]: withDay(withDay(x.off[s.from], s.give, false), s.take, true),
  [s.to]: withDay(withDay(x.off[s.to], s.take, false), s.give, true),
});
export function urgent(x: Plan, u: Urgent): Pick<Plan, "off" | "absent"> {
  const off = { ...x.off },
    absent = { ...x.absent };
  if (u.absent) {
    const target = u.charged ? off : absent;
    target[u.absent] = withDay(target[u.absent], u.day, true);
  }
  if (u.cover)
    for (const target of [off, absent])
      target[u.cover] = withDay(target[u.cover], u.day, false);
  return { off, absent };
}
export type ChangeAction = "fix" | "swap" | "decide" | "urgent";
// 체험용. 실제 규칙은 supabase/009.sql의 change_as에 같은 내용으로 있다.
export function change(
  x: Plan,
  me: string,
  action: ChangeAction,
  payload: any,
  today: string,
): Partial<Plan> {
  if (action === "fix") {
    const { employee, day, on } = payload;
    if (!["open", "closed", "draft"].includes(x.phase))
      throw Error("공개한 근무표에는 휴무를 고정할 수 없습니다.");
    if (
      on &&
      (!x.requests[employee]?.must?.includes(day) || x.mandatory.includes(day))
    )
      throw Error("직원이 꼭 쉬어야 한다고 표시한 날만 고정할 수 있습니다.");
    return {
      fixed: {
        ...x.fixed,
        [employee]: withDay(x.fixed?.[employee], day, on),
      },
    };
  }
  if (x.phase !== "published")
    throw Error("근무표를 확정한 뒤에 바꿀 수 있습니다.");
  const swaps = x.swaps ?? [];
  if (action === "swap") {
    const s = { ...payload, from: me } as Swap;
    if (!swapFits(x, s))
      throw Error("근무표가 바뀌었습니다. 교환할 날짜를 다시 확인하세요.");
    if (!swapOpen(x, Math.min(s.give, s.take), today))
      throw Error("교환 요청 마감이 지났습니다. 관리자에게 문의하세요.");
    if (
      swaps.some(
        (o) => o.status === "wait" && o.from === me && o.give === s.give,
      )
    )
      throw Error("이 휴무일은 이미 교환을 요청했습니다.");
    return {
      swaps: [
        ...swaps,
        { ...s, id: crypto.randomUUID(), status: "wait", at: today },
      ],
    };
  }
  if (action === "decide") {
    const s = swaps.find((o) => o.id === payload.id && o.status === "wait");
    if (!s) throw Error("이미 처리한 요청입니다.");
    if (payload.ok && !swapFits(x, s))
      throw Error(
        "근무표가 바뀌어 승인할 수 없습니다. 사유를 적어 반려하세요.",
      );
    if (payload.ok && datestr(x.month, Math.min(s.give, s.take)) < today)
      throw Error("이미 지난 날짜는 교환할 수 없습니다.");
    if (!payload.ok && !payload.reason?.trim())
      throw Error("반려 사유를 입력하세요.");
    const done: Swap = {
      ...s,
      status: payload.ok ? "ok" : "no",
      done: today,
      ...(payload.ok ? {} : { reason: payload.reason.trim() }),
    };
    return {
      swaps: swaps.map((o) => (o === s ? done : o)),
      ...(payload.ok ? { off: swapped(x, s) } : {}),
    };
  }
  const u = payload as Urgent;
  if (!u.reason?.trim()) throw Error("변경 사유를 입력하세요.");
  if (
    (!u.absent && !u.cover) ||
    (u.absent && isAway(x, u.absent, u.day)) ||
    (u.cover && !isAway(x, u.cover, u.day))
  )
    throw Error("근무표가 바뀌었습니다. 날짜와 직원을 다시 확인하세요.");
  return {
    ...urgent(x, u),
    changes: [...(x.changes ?? []), { ...u, at: today }],
  };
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
      days(x.month).map((d) => [date(d), pre ? needed(x, d) : reachable(x, d)]),
    ),
    mandatory_work_dates: x.mandatory.map(date),
    preferred_weekdays: pre
      ? {}
      : Object.fromEntries(
          x.staff.map((e) => [e.id, x.requests[e.id]?.pref || []]),
        ),
    fixed_days_off: pre
      ? []
      : x.staff.flatMap((e) =>
          fixedDays(x, e.id).map((d) => ({ id: e.id, date: date(d) })),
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
    const margin = supply(x, pre ? needed : reachable);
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
      if (data.state === "INFEASIBLE")
        return reject(
          new Infeasible(
            "편성 불가. 최소 인원과 휴무 횟수, 주별 출근 목표, 전원 출근일, 고정한 휴무를 확인하세요.",
          ),
        );
      if (!data.rows || (!pre && data.state !== "OPTIMAL"))
        return reject(
          Error(data.error || "최적성을 확인하지 못했습니다. 다시 시도하세요."),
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
      const violations = [
        ...quotaIssues(x, off),
        ...shortDays(x, off, pre ? needed : reachable).map(
          (d) => d + "일 근무 인원 부족",
        ),
      ];
      if (violations.length) return reject(Error(violations.join(", ")));
      resolve(off);
    };
    worker.postMessage({ x: solverInput(x, pre), seed: 42 });
  });
}

export function workflow(x: Plan, today: string) {
  const key =
    x.phase !== "open"
      ? x.phase
      : today < x.start
        ? "ready"
        : today > x.end
          ? "expired"
          : "open";
  const steps = {
    setup: [
      "조건 설정",
      "이번 달 근무 조건을 정해 주세요",
      "근무 조건 설정",
      3,
    ],
    ready: [
      "신청 시작 전",
      "신청 기간과 참여 직원을 확인하세요",
      "근무 조건 보기",
      3,
    ],
    open: ["신청 접수", "휴무 신청을 받고 있어요", "신청 현황 보기", 0],
    expired: [
      "기간 종료",
      "신청 기간이 끝났어요. 근무표를 편성하세요",
      "자동 편성 실행",
      0,
    ],
    closed: [
      "신청 마감",
      "신청을 바탕으로 근무표를 편성하세요",
      "자동 편성 실행",
      0,
    ],
    draft: ["검토 중", "공개 전 근무표를 검토하세요", "초안 확인", 0],
    published: [
      "공개 완료",
      "직원에게 근무표를 공개했어요",
      "확정 근무표 보기",
      0,
    ],
  } as const;
  const [label, title, button, page] = steps[key];
  return { key, label, title, button, page };
}

export class Infeasible extends Error {}
export function checkResult(error: unknown) {
  if (error === null)
    return {
      state: "feasible",
      message: "편성 가능. 모든 필수 조건을 만족하는 근무표를 확인했습니다.",
    };
  if (error instanceof Infeasible)
    return { state: "infeasible", message: error.message };
  return {
    state: "unknown",
    message:
      "판단 미완료. " +
      (error instanceof Error ? error.message : "다시 시도하세요."),
  };
}

export function preflight(x: Plan) {
  const ds = days(x.month),
    n = ds.length,
    size = x.staff.length;
  const invalid =
    !x.start ||
    !x.end ||
    x.start > x.end ||
    !size ||
    x.staff.some(
      (e) =>
        !e.name.trim() ||
        !Number.isInteger(e.quota) ||
        e.quota < 0 ||
        e.quota > (e.role === "part" ? 7 : n),
    ) ||
    [x.min, swapDays(x), ...Object.values(x.overrides)].some(
      (v) => !Number.isInteger(v) || v < 1,
    ) ||
    swapDays(x) > 28;
  const required = ds.reduce((sum, d) => sum + needed(x, d), 0);
  const available = x.staff.reduce((sum, e) => sum + n - quotaOff(x, e), 0);
  const margin = available - required;
  const short = ds.filter((d) => needed(x, d) > size);
  const blocked = x.staff.filter((e) =>
    e.role === "part"
      ? weeks(x.month).some(
          (w) =>
            w.filter((d) => x.mandatory.includes(d)).length >
            Math.round((w.length * e.quota) / 7),
        )
      : x.mandatory.length > n - e.quota,
  );
  const checks = [
    {
      label: "전체 근무 인일",
      ok: margin >= 0,
      help:
        Math.max(0, -margin) +
        "인일 부족. 직원을 추가하거나 최소 인원을 낮추세요.",
    },
    {
      label: "날짜별 최소 인원",
      ok: !short.length,
      help: short.join(", ") + "일의 최소 인원을 조정하세요.",
    },
    {
      label: "전원 출근일",
      ok: !blocked.length,
      help:
        blocked.map((e) => e.name).join(", ") +
        "의 근무 목표가 전원 출근일과 충돌합니다.",
    },
  ];
  const state = invalid
    ? "invalid"
    : checks.some((c) => !c.ok)
      ? "infeasible"
      : "necessary";
  const message = invalid
    ? "입력 오류. 신청 기간, 교환 마감, 참여 직원, 인원, 횟수를 확인하세요."
    : state === "infeasible"
      ? "편성 불가. 아래 조건을 조정하세요."
      : "기본 조건 통과. 사전 검증으로 실제 편성 가능 여부를 확인하세요.";
  return { required, available, margin, checks, state, message };
}

export function baseChange(min: number) {
  return { min, overrides: {} };
}
export function dailyChange(x: Plan, day: number, value: number, all: boolean) {
  const overrides = { ...x.overrides };
  if (value === x.min) delete overrides[day];
  else overrides[day] = value;
  const mandatory = x.mandatory.filter((d) => d !== day);
  if (all) mandatory.push(day);
  return { overrides, mandatory: mandatory.sort((a, b) => a - b) };
}

export type Season = "peak" | "off";
export function seasonChange(
  x: Plan,
  season: Season,
  value?: number,
): Partial<Plan> {
  const seasonMin = { ...x.seasonMin, [x.season ?? "off"]: x.min };
  const min = value ?? seasonMin[season] ?? x.min;
  return {
    season,
    seasonMin: { ...seasonMin, [season]: min },
    min,
    ...(season === (x.season ?? "off") && value !== undefined
      ? { overrides: {} }
      : {}),
  };
}
export function suggestMin(x: Plan) {
  if (preflight(x).state !== "infeasible") return null;
  for (let min = Math.min(x.staff.length, x.min - 1); min >= 1; min--) {
    if (preflight({ ...x, min }).state === "necessary") return min;
  }
  return null;
}
