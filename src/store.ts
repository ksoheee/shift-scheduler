import { crowded, example, past } from "./example";
import { createClient } from "@supabase/supabase-js";
import {
  crowdedDays,
  initial,
  sample,
  change,
  shift,
  quotaIssues,
  shortDays,
  type ChangeAction,
  type Plan,
  type Person,
} from "./domain";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const invite = location.hash.startsWith("#staff=")
  ? location.hash.slice(7) || "invalid"
  : "";
export const adminLink = location.hash.startsWith("#admin=")
  ? location.hash.slice(7) || "invalid"
  : "";
if (invite || adminLink)
  history.replaceState(null, "", location.pathname + location.search);
// 열려 있던 탭에 링크를 붙여 넣어도 처음부터 연다.
window.addEventListener("hashchange", () => {
  if (/^#(staff|admin)=/.test(location.hash)) location.reload();
});
export const staffKey = "haru.staff." + url;
export const session =
  url && key && !adminLink ? localStorage.getItem(staffKey) : null;
export const db = url && key ? createClient(url, key) : null;
export const local =
  !db &&
  !url &&
  !key &&
  (import.meta.env.DEV || import.meta.env.MODE === "demo");
export type State = {
  admin: boolean;
  // 근무표에 나오지 않고 첫 관리자의 가입 링크를 만드는 계정
  operator?: boolean;
  me: string;
  team: Person[];
  plan: Plan | null;
  // 월별로 처리하지 않은 교환 요청 수. 관리자에게만 온다.
  waiting?: Record<string, number>;
};
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(
    new Date(),
  );
export const tour = local && new URLSearchParams(location.search).has("tour");
export const scenarios = {
  setup: "근무 조건 설정 전",
  ready: "신청 시작 전",
  open: "신청 받는 중",
  crowded: "신청이 몰린 경우",
  closed: "신청 마감, 편성 전",
  draft: "자동 편성 후, 확정 전",
  published: "확정 근무표",
  infeasible: "편성 불가 (인원 부족)",
  unknown: "판정 불가 (시간 초과 흉내)",
};
export type Scenario = keyof typeof scenarios;
const scenario = new URLSearchParams(location.search).get("tour") ?? "";
export const preview = tour
  ? scenario in scenarios
    ? (scenario as Scenario)
    : "setup"
  : null;
export const demoMonth =
  !preview || ["closed", "draft", "published"].includes(preview)
    ? "2026-12"
    : "2027-01";
export const homeMonth = () =>
  local ? demoMonth : shift(today().slice(0, 7), 1);
const prefix = tour ? "haru.tour." + preview + "." : "haru.v1.";
const storage = (m: string) => prefix + m;
const teamKey = tour ? prefix + "team" : "haru.team";
export function resetDemo() {
  for (const key of Object.keys(localStorage))
    if (key.startsWith(prefix) || key === teamKey) localStorage.removeItem(key);
}
function after(n: number) {
  const d = new Date(today() + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export async function load(m: string, who: string): Promise<State> {
  if (db) {
    const read = () =>
      session
        ? db!.rpc("staff_calendar_read", { m, session_token: session })
        : db!.rpc("calendar_read", { m });
    let { data, error } = await read();
    // 가입 후 첫 접속에만 관리자 등록을 확인한다.
    if (!session && error?.code === "P0001") {
      const membership = await db.rpc("claim_membership");
      if (membership.error)
        throw Error(
          "관리자 등록 정보를 확인하지 못했습니다. 연결 설정을 확인해 주세요.",
        );
      if (!membership.data) {
        const { user } = (await db.auth.getSession()).data.session ?? {};
        const token = adminLink || user?.user_metadata?.admin_link;
        if (!token)
          throw Error(
            "관리자 계정이 아닙니다. 관리자는 가입 링크로, 직원은 개인 전용 링크로 접속하세요.",
          );
        const joined = await db.rpc("use_admin_link", {
          token,
          employee_name:
            user?.user_metadata?.name || user?.email?.split("@")[0] || "",
        });
        if (joined.error?.code === "P0001") throw joined.error;
        if (joined.error)
          throw Error(
            "관리자 가입을 마치지 못했습니다. 네트워크를 확인하고 다시 시도하세요.",
          );
      }
      ({ data, error } = await read());
    }
    if (error?.code === "P0001") throw error;
    if (error)
      throw Error(
        "자료를 불러오지 못했습니다. 네트워크를 확인하고 다시 시도하세요.",
      );
    return data;
  }
  if (!local) throw Error("Supabase 연결 설정이 필요합니다.");
  const base = sample(),
    text = localStorage.getItem(storage(m));
  const team: Person[] =
    JSON.parse(localStorage.getItem(teamKey) || "null") || base.staff;
  const plan: Plan = text
    ? JSON.parse(text)
    : m === base.month
      ? {
          ...base,
          ...structuredClone(example),
          phase:
            preview === "closed"
              ? "closed"
              : tour && preview !== "draft"
                ? "published"
                : "draft",
        }
      : m === "2026-11"
        ? { ...initial(m, base.staff), ...structuredClone(past) }
        : initial(m, team);
  if (preview === "closed" && !text && m === base.month) plan.off = {};
  if (preview && !text && m === "2027-01") {
    plan.start = today();
    plan.end = after(5);
    if (preview === "ready") {
      plan.phase = "open";
      plan.start = after(2);
      plan.end = after(7);
    }
    if (preview === "open") {
      plan.phase = "open";
      plan.requests = structuredClone(example.requests);
      delete plan.requests.A;
      delete plan.requests.H;
    }
    if (preview === "crowded") {
      plan.phase = "open";
      plan.requests = structuredClone(crowded);
    }
    if (preview === "infeasible") plan.min = 7;
  }
  if (plan.phase === "open" && today() > plan.end) plan.phase = "closed";
  if (who !== "admin") {
    if (!plan.staff.some((e) => e.id === who) || plan.phase === "setup")
      return { me: who, admin: false, team: [], plan: null };
    if (plan.phase !== "published") {
      plan.off = {};
      plan.crowded = crowdedDays(plan);
    }
    // 실제 DB(004)처럼 최소 인원과 다른 직원의 직책, 횟수를 보내지 않는다.
    const visible: Partial<Plan> = plan;
    delete visible.min;
    delete visible.overrides;
    delete visible.season;
    delete visible.seasonMin;
    delete visible.exception;
    // 다른 직원의 결근은 휴무로만 보이고 사유와 차감 여부는 보내지 않는다.
    for (const id in plan.absent)
      if (id !== who)
        plan.off[id] = [...(plan.off[id] ?? []), ...plan.absent[id]];
    plan.absent = { [who]: plan.absent?.[who] ?? [] };
    plan.fixed = { [who]: plan.fixed?.[who] ?? [] };
    plan.swaps = plan.swaps?.filter((s) => [s.from, s.to].includes(who));
    plan.changes = plan.changes
      ?.filter((c) => [c.absent, c.cover].includes(who))
      .map(({ reason, charged, ...c }) =>
        c.absent === who ? { ...c, charged } : c,
      );
    plan.staff = plan.staff.map((e) =>
      e.id === who ? e : ({ id: e.id, name: e.name } as Person),
    );
    for (const id in plan.requests)
      if (id !== who)
        plan.requests[id] = {
          dates: plan.requests[id].dates,
          pref: [],
          notes: {},
        };
  }
  // 체험용 관리자는 매니저 강민서를 겸한다.
  const admin = who === "admin";
  const waits = plan.swaps?.filter((s) => s.status === "wait").length;
  return {
    me: admin ? "A" : who,
    admin,
    team,
    plan,
    ...(admin && waits ? { waiting: { [m]: waits } } : {}),
  };
}
// 홈은 다음 달을 보여 준다. 관리자가 이번 달을 아직 공개하지 않았거나
// 직원의 다음 달 일정이 없으면 이번 달을 보여 준다.
export async function loadHome(who: string) {
  const next = homeMonth();
  const month = shift(next, -1);
  const [state, now] = await Promise.all([load(next, who), load(month, who)]);
  if (!state.admin && state.plan) return { month: next, state };
  return now.plan && (!state.admin || now.plan.phase !== "published")
    ? { month, state: now }
    : { month: next, state };
}
export type Action =
  | "conditions"
  | "open"
  | "close"
  | "request"
  | "draft"
  | "publish"
  | ChangeAction;
export async function save(
  x: Plan,
  me: string,
  action: Action,
  payload: unknown = {},
) {
  if (db) {
    if (session) {
      if (action === "swap") {
        const { error } = await db.rpc("staff_swap", {
          m: x.month,
          payload,
          session_token: session,
        });
        if (error) throw error;
        return;
      }
      if (action !== "request") throw Error("관리자 전용");
      const { error } = await db.rpc("staff_request", {
        m: x.month,
        expected: x.version,
        payload,
        session_token: session,
      });
      if (error) throw error;
      return;
    }
    const { error } = await db.rpc("calendar_save", {
      m: x.month,
      expected: x.version,
      action,
      payload,
    });
    if (error) throw error;
    return;
  }
  const p = (await load(x.month, "admin")).plan!;
  if (p.version !== x.version)
    throw Error("다른 변경이 있습니다. 새로고침하세요.");
  if (action === "open") {
    Object.assign(p, payload);
    p.phase = "open";
    localStorage.setItem(teamKey, JSON.stringify(p.staff));
  }
  if (action === "conditions") {
    if (p.phase !== "closed" && p.phase !== "open")
      throw Error("자동 편성 후에는 조건을 변경할 수 없습니다.");
    const {
      start,
      end,
      min,
      season,
      seasonMin,
      mandatory,
      overrides,
      swapDays,
    } = payload as Plan;
    Object.assign(p, {
      start,
      end,
      min,
      season,
      seasonMin,
      mandatory,
      overrides,
      swapDays,
    });
  }
  if (action === "close") p.phase = "closed";
  if (action === "request") {
    if (p.phase !== "open" || today() < p.start || today() > p.end)
      throw Error("신청 기간을 확인하세요.");
    const req = payload as Plan["requests"][string],
      person = p.staff.find((e) => e.id === me);
    if (
      !person ||
      req.dates.some(
        (d) => p.mandatory.includes(d) && !p.requests[me]?.dates.includes(d),
      ) ||
      (person.role !== "part" && req.dates.length > person.quota)
    )
      throw Error("신청 한도와 전원 출근일을 확인하세요.");
    Object.assign(p.requests, { [me]: payload });
  }
  if (action === "draft") {
    p.off = payload as Plan["off"];
    p.phase = "draft";
  }
  if (action === "publish") {
    const { reason } = payload as { reason?: string };
    if (quotaIssues(p, p.off).length) throw Error("편성 오류");
    if (shortDays(p, p.off).length && !reason?.trim())
      throw Error("인원이 부족한 날이 있습니다. 사유를 입력하세요.");
    p.exception = reason?.trim();
    p.phase = "published";
  }
  if (["fix", "swap", "decide", "urgent"].includes(action))
    Object.assign(p, change(p, me, action as ChangeAction, payload, today()));
  p.version++;
  localStorage.setItem(storage(p.month), JSON.stringify(p));
}
