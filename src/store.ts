import { example } from "./example";
import { createClient } from "@supabase/supabase-js";
import {
  shift,
  initial,
  sample,
  issues,
  type Plan,
  type Person,
} from "./domain";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const invite = location.hash.startsWith("#staff=")
  ? location.hash.slice(7) || "invalid"
  : "";
if (invite) history.replaceState(null, "", location.pathname + location.search);
export const staffKey = "haru.staff." + url;
export const session = url && key ? localStorage.getItem(staffKey) : null;
export const db = url && key ? createClient(url, key) : null;
export const local =
  !db &&
  !url &&
  !key &&
  (import.meta.env.DEV || import.meta.env.MODE === "demo");
export type State = {
  admin: boolean;
  me: string;
  team: Person[];
  plan: Plan | null;
};
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(
    new Date(),
  );
export const tour = local && new URLSearchParams(location.search).has("tour");
const scenario = new URLSearchParams(location.search).get("tour") ?? "";
export const preview =
  tour && ["open", "draft", "published"].includes(scenario ?? "")
    ? scenario
    : "setup";
const prefix = tour ? "haru.tour." + preview + "." : "haru.v1.";
const storage = (m: string) => prefix + m;
const teamKey = tour ? prefix + "team" : "haru.team";
export async function load(m: string, who: string): Promise<State> {
  if (db) {
    if (session) {
      const { data, error } = await db.rpc("staff_calendar_read", {
        m,
        session_token: session,
      });
      if (error) throw error;
      return data;
    }
    const membership = await db.rpc("claim_membership");
    if (membership.error)
      throw Error(
        "관리자 등록 정보를 확인하지 못했습니다. 연결 설정을 확인해 주세요.",
      );
    if (!membership.data)
      throw Error(
        "관리자 계정이 아닙니다. 직원은 개인 전용 링크로 접속하세요.",
      );
    const { data, error } = await db.rpc("calendar_read", { m });
    if (error) throw error;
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
          phase: tour && preview !== "draft" ? "published" : "draft",
        }
      : initial(m, team);
  if (tour && !text && m === "2027-01") {
    if (preview === "open") {
      plan.phase = "open";
      plan.requests = structuredClone(example.requests);
      delete plan.requests.G;
      delete plan.requests.H;
    }
    plan.start = today();
    plan.end = shift(today().slice(0, 7), 1) + "-05";
  }
  if (plan.phase === "open" && today() > plan.end) plan.phase = "closed";
  if (who !== "admin") {
    if (!plan.staff.some((e) => e.id === who) || plan.phase === "setup")
      return { me: who, admin: false, team: [], plan: null };
    if (plan.phase !== "published") plan.off = {};
    for (const id in plan.requests)
      if (id !== who)
        plan.requests[id] = {
          dates: plan.requests[id].dates,
          pref: [],
          notes: {},
        };
  }
  return { me: who, admin: who === "admin", team, plan };
}
export type Action =
  "conditions" | "open" | "close" | "request" | "draft" | "publish";
export async function save(
  x: Plan,
  me: string,
  action: Action,
  payload: unknown = {},
) {
  if (db) {
    if (session) {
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
    const { start, end, min, season, seasonMin, mandatory, overrides } =
      payload as Plan;
    Object.assign(p, {
      start,
      end,
      min,
      season,
      seasonMin,
      mandatory,
      overrides,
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
    if (issues(p, p.off).length) throw Error("편성 오류");
    p.phase = "published";
  }
  p.version++;
  localStorage.setItem(storage(p.month), JSON.stringify(p));
}
