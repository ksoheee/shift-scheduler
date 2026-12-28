import { Conditions } from "./Conditions";
import { Roster } from "./Roster";
import { StaffRow } from "./StaffRow";
import { RequestFlow } from "./RequestFlow";
import "./conditions.css";
import { AdminHome } from "./AdminHome";
import { MyRequests, StaffHome } from "./StaffHome";
import {
  invite,
  session,
  staffKey,
  preview,
  scenarios,
  homeMonth,
  resetDemo,
} from "./store";
import { Admins, StaffForm, StaffLinks, Login, Connect } from "./accounts";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Users,
  Settings2,
  RefreshCw,
  LogOut,
  Send,
  Sparkles,
  CalendarCheck2,
  ClipboardList,
  ArrowRight,
  Plus,
  House,
  ArrowLeftRight,
  X,
} from "lucide-react";
import {
  shift,
  initial,
  sample,
  workflow,
  preflight,
  checkResult,
  changeRoster,
  needed,
  quotaIssues,
  shortDays,
  solve,
  empty,
  requestProgress,
  type Plan,
  type RequestData,
  type Person,
  type RosterAction,
} from "./domain";
import {
  db,
  local,
  load,
  loadHome,
  save,
  today,
  type State,
  type Action,
} from "./store";
import "@fontsource-variable/noto-sans-kr";
import "./style.css";
import "./admin.css";
import { RequestStatus } from "./RequestStatus";
import { ChangeRequests } from "./Changes";
const stages = {
  setup: "설정 중",
  open: "신청 접수",
  closed: "신청 마감",
  draft: "검토 중",
  published: "공개 완료",
};
// 화면 번호: 0 근무표(직원 캘린더), 1 휴무 신청, 2 직원 관리, 3 운영 설정, 4 홈, 5 내 요청, 6 변경 요청
const tabs = [
  "근무표",
  "휴무 신청",
  "직원 관리",
  "운영 설정",
  "홈",
  "내 요청",
  "변경 요청",
];
const icons = [
  CalendarDays,
  ClipboardList,
  Users,
  Settings2,
  House,
  ClipboardList,
  ArrowLeftRight,
];
const nameMonth = (m: string) =>
  m.slice(0, 4) + "년 " + Number(m.slice(5)) + "월";
function Brand() {
  return (
    <strong className="brand">
      <i>
        <CalendarCheck2 size={22} />
      </i>
      하루표
    </strong>
  );
}
// 뒤로가기로 돌아갈 수 있게 보던 화면을 브라우저 기록에 남긴다.
// month가 비어 있으면 홈의 달, sub는 화면 안의 탭이나 신청 단계다.
type View = { page: number; month: string; sub?: string };
const start: View = { page: 4, month: "" };
const saved = (state: unknown): View =>
  typeof (state as View | null)?.page === "number" ? (state as View) : start;
function App() {
  const [recovery, recover] = useState(false);
  const [who, user] = useState(local ? "admin" : session ? "staff" : "");
  useEffect(() => {
    if (!db || session || invite) return;
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") recover(true);
      if (event === "SIGNED_OUT") {
        recover(false);
        reset();
      }
      user(s?.user.id || "");
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const [view, show] = useState(() => saved(history.state));
  const now = useRef(view);
  const open = (next: Partial<View>, how: "push" | "replace" = "push") => {
    now.current = { ...now.current, sub: undefined, ...next };
    history[`${how}State`](now.current, "");
    show(now.current);
  };
  const { page: selected, month: picked, sub } = view;
  const [home, setHome] = useState(homeMonth);
  const m = picked || home;
  const unsaved = useRef(false);
  const [v, refresh] = useState(0);
  // 새로 불러올 때마다 바뀌어 작업 화면을 처음 상태로 되돌린다.
  const [loadedAt, stamp] = useState(0);
  const [stale, setStale] = useState(false);
  const shown = useRef<Awaited<ReturnType<typeof loadHome>> | null>(null);
  const loaded = useRef<() => void>(undefined);
  const [state, set] = useState<State | null>(null),
    [error, err] = useState("");
  const reset = () => {
    set(null);
    open(start, "replace");
  };
  const leave = () =>
    !unsaved.current ||
    confirm("저장하지 않은 변경 내용이 사라집니다. 계속할까요?");
  const move = (n: number) => {
    if (!leave()) return;
    set(null);
    open({ month: shift(m, n) });
  };
  const go = (i: number) => {
    if (i !== 4 || !picked || (unsaved.current && m === home)) {
      if (i !== selected) open({ page: i });
    } else if (leave()) {
      set(null);
      open(start);
    }
  };
  const [busy, wait] = useState(false);
  const working = useRef(false);
  working.current = busy;
  useEffect(() => {
    const back = (e: PopStateEvent) => {
      const next = { ...saved(e.state) };
      const same = (next.month || home) === m;
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
      // 열린 창만 닫거나 이동을 취소할 때는 보던 화면을 기록에 되돌려 놓는다.
      if (dialog || busy || (!same && !leave())) {
        dialog?.close();
        history.pushState(now.current, "");
        return;
      }
      if (same) next.month = picked;
      else set(null);
      now.current = next;
      show(next);
    };
    const exit = (e: BeforeUnloadEvent) => {
      if (unsaved.current) e.preventDefault();
    };
    window.addEventListener("popstate", back);
    window.addEventListener("beforeunload", exit);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("beforeunload", exit);
    };
  });
  const [date, setDate] = useState(today);
  useEffect(() => {
    const tick = () => setDate(today());
    const timer = setInterval(tick, 15000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const reload = () => {
    set(null);
    refresh((i) => i + 1);
  };
  useEffect(() => {
    err("");
    setStale(false);
    unsaved.current = false;
    if (!who || invite) return;
    let live = true,
      reading = true;
    const read = async () =>
      picked
        ? { month: picked, state: await load(picked, who) }
        : loadHome(who);
    const apply = (next: Awaited<ReturnType<typeof read>>) => {
      shown.current = next;
      if (!picked) setHome(next.month);
      set(next.state);
      err("");
      setStale(false);
    };
    read()
      .then((next) => {
        if (!live) return;
        apply(next);
        stamp((i) => i + 1);
      })
      .catch((e) => live && err(e.message))
      .finally(() => {
        reading = false;
        loaded.current?.();
      });
    // 다른 사람이 저장한 내용을 반영한다. 고치던 내용은 덮어쓰지 않는다.
    // shortcut: 5초마다 다시 읽는다. 동시 접속이 수백 명이 되면 Supabase Realtime으로 바꾼다.
    const poll = async () => {
      if (!db || reading || working.current || document.hidden) return;
      reading = true;
      try {
        const next = await read(),
          old = shown.current;
        if (!live || working.current) return;
        if (JSON.stringify(next) === JSON.stringify(old)) return;
        const mine = (s: typeof next) =>
          JSON.stringify(s.state.plan?.requests[s.state.me]);
        if (
          unsaved.current &&
          old &&
          (next.state.admin ||
            next.month !== old.month ||
            mine(next) !== mine(old))
        ) {
          if (next.state.plan?.version !== old.state.plan?.version)
            setStale(true);
          return;
        }
        apply(next);
      } catch (e) {
        // 통신이 잠시 끊긴 것은 넘기고, 접속 권한이 없어졌을 때만 알린다.
        if (live && (e as { code?: string }).code === "P0001")
          err((e as Error).message);
      } finally {
        reading = false;
      }
    };
    const timer = setInterval(poll, 5000);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [who, picked, v]);
  useEffect(() => {
    const fn = (e: StorageEvent) => {
      if (e.key === staffKey || !e.key) location.reload();
      else if (local) reload();
    };
    window.addEventListener("storage", fn);
    return () => window.removeEventListener("storage", fn);
  }, []);
  if (invite) return <Connect />;
  if (!who || recovery)
    return <Login recovery={recovery} done={() => recover(false)} />;
  const admin = state?.admin,
    team = state?.team || [];
  const menus = state?.operator
    ? [4, 0, 6, 2, 3]
    : admin
      ? [4, 0, 6, 2, 3, 1]
      : [4, 0, 5];
  const page =
    state && !(admin ? menus : [...menus, 1]).includes(selected) ? 4 : selected;
  const waiting = Object.values(state?.waiting ?? {}).reduce(
    (a, b) => a + b,
    0,
  );
  const menu = !admin && page === 1 ? 4 : page;
  const nav = (
    <div className="nav">
      {menus.map((i) => {
        const t = !admin && i === 0 ? "캘린더" : tabs[i];
        const Icon = icons[i];
        return (
          <button
            disabled={busy}
            className={menu === i ? "active" : ""}
            key={t}
            onClick={() => go(i)}
          >
            <Icon />
            {t}
            {i === 6 && !!waiting && (
              <em aria-label={"대기 " + waiting + "건"}>{waiting}</em>
            )}
          </button>
        );
      })}
    </div>
  );
  return (
    <>
      <header>
        <div className="bar">
          <button
            className="home-logo"
            aria-label="하루표 홈으로"
            disabled={busy}
            onClick={() => go(4)}
          >
            <Brand />
          </button>
          {nav}
          <div className="identity">
            {local ? (
              <>
                <span className="demo">로컬 체험</span>
                <select
                  aria-label="체험 계정"
                  disabled={busy}
                  value={who}
                  onChange={(e) => {
                    user(e.target.value);
                    reset();
                  }}
                >
                  <option value="admin">관리자 (강민서)</option>
                  {(team.length ? team : sample().staff).map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <span>
                  {admin
                    ? state.operator
                      ? "운영자"
                      : "관리자"
                    : state?.plan?.staff.find((e) => e.id === state?.me)
                        ?.name || "직원"}
                </span>
                <button
                  title="로그아웃"
                  onClick={async () => {
                    if (!session) return void db?.auth.signOut();
                    if (
                      !confirm(
                        "이 기기의 연결을 끊을까요? 다시 접속하려면 새 링크가 필요합니다.",
                      )
                    )
                      return;
                    const result = await db?.rpc("staff_logout", {
                      session_token: session,
                    });
                    if (result?.error) {
                      alert(
                        "연결 해제에 실패했습니다. 네트워크를 확인하고 다시 시도하세요.",
                      );
                      return;
                    }
                    localStorage.removeItem(staffKey);
                    history.replaceState(null, "");
                    location.reload();
                  }}
                >
                  <LogOut />
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main>
        {local && (
          <div className="demo-jump">
            <label>
              체험할 상황{" "}
              <select
                aria-label="체험할 상황"
                value={preview ?? ""}
                disabled={busy}
                onChange={(e) => {
                  location.search = e.target.value && "?tour=" + e.target.value;
                }}
              >
                <option value="">자유 체험</option>
                {Object.entries(scenarios).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={busy}
              onClick={() => {
                if (!confirm("이 상황에서 바꾼 내용을 지우고 처음부터 할까요?"))
                  return;
                resetDemo();
                history.replaceState(null, "");
                location.reload();
              }}
            >
              처음부터
            </button>
            <small>가상 직원 8명, 이 브라우저에만 저장</small>
          </div>
        )}
        <div className="heading">
          <div className="flex">
            <h1>
              {admin && page === 3
                ? !state?.plan || state.plan.phase === "setup"
                  ? "근무 조건 정하기"
                  : "근무 조건"
                : !admin && page === 0
                  ? "캘린더"
                  : tabs[page]}
            </h1>
            {admin && !state?.plan && <span className="stage">조건 설정</span>}
            {state?.plan && (
              <span className={"stage " + state.plan.phase}>
                {admin
                  ? workflow(state.plan, date).label
                  : stages[state.plan.phase]}
              </span>
            )}
          </div>
          <div className="flex month">
            {page !== 4 && (
              <button
                disabled={busy}
                aria-label="이전 달"
                onClick={() => move(-1)}
              >
                <ChevronLeft />
              </button>
            )}
            <b>{nameMonth(m)}</b>
            {page !== 4 && (
              <button
                disabled={busy}
                aria-label="다음 달"
                onClick={() => move(1)}
              >
                <ChevronRight />
              </button>
            )}
            <button
              disabled={busy}
              title="새로고침"
              onClick={() => leave() && reload()}
            >
              <RefreshCw />
            </button>
          </div>
        </div>
        {stale && (
          <p role="status" className="note">
            이 달의 내용이 다른 곳에서 먼저 저장됐습니다. 지금 고친 내용은
            저장되지 않을 수 있으니 필요한 내용을 적어 두고 새로고침해 주세요.
          </p>
        )}
        {error ? (
          <section className="card empty">
            <p role="alert">{error}</p>
            <button className="outline" onClick={reload}>
              다시 확인
            </button>
          </section>
        ) : !state ? (
          <p>불러오는 중…</p>
        ) : !admin && !state.plan ? (
          <section className="card empty">
            이 달에 등록된 근무 일정이 없습니다.
          </section>
        ) : (
          <Workspace
            key={m + who + loadedAt}
            state={state}
            m={m}
            page={page}
            go={go}
            sub={sub}
            open={(sub) => open({ sub })}
            see={(month) => {
              if (!leave()) return;
              set(null);
              open({ month, page: 6 });
            }}
            home={home}
            touch={() => {
              unsaved.current = true;
            }}
            refresh={async (to = page) => {
              await new Promise<void>((done) => {
                loaded.current = done;
                // 공개한 뒤에도 보던 달에 머문다.
                open({ month: m, sub: now.current.sub }, "replace");
                refresh((i) => i + 1);
              });
              loaded.current = undefined;
              open({ page: to }, to === page ? "replace" : "push");
            }}
            wait={wait}
            busy={busy}
          />
        )}
      </main>
    </>
  );
}
type Props = {
  state: State;
  m: string;
  page: number;
  home: string;
  go: (i: number) => void;
  sub?: string;
  open: (sub: string) => void;
  see: (month: string) => void;
  touch: () => void;
  refresh: (to?: number) => Promise<void>;
  busy: boolean;
  wait: (b: boolean) => void;
};
function Workspace({
  state,
  m,
  home,
  page,
  go,
  sub,
  open,
  see,
  touch,
  refresh,
  busy,
  wait,
}: Props) {
  const { admin, me, operator } = state;
  const [team, setTeam] = useState(state.team);
  const [x, edit] = useState<Plan>(() => state.plan || initial(m, team));
  const [r, request] = useState<RequestData>(x.requests[me] || empty());
  const [notice, say] = useState(""),
    [dirty, mark] = useState(false),
    [newName, setName] = useState("");
  const dayInKorea = today();
  useEffect(() => {
    if (x.phase === "open" && dayInKorea > x.end)
      edit((p) => ({ ...p, phase: "closed" }));
  }, [dayInKorea, x.end, x.phase]);
  const draft = x.phase === "draft",
    published = x.phase === "published",
    setup = x.phase === "setup",
    has = draft || published;
  const tab = sub ?? (has ? "roster" : "requests");
  const [revision, revise] = useState<Plan>();
  // 다른 사람이 저장한 내용이 들어오면 화면만 바꾸고 작성 중인 신청은 둔다.
  const synced = useRef(state);
  useEffect(() => {
    if (synced.current === state) return;
    synced.current = state;
    const next = state.plan || initial(m, state.team);
    setTeam(state.team);
    edit(next);
    revise((current) => current && next);
    if (JSON.stringify(r) === JSON.stringify(x.requests[me] || empty()))
      request(next.requests[me] || empty());
  }, [state]);
  const { off, staff } = x;
  const broken = admin && draft ? quotaIssues(x, off) : [],
    short = admin && draft ? shortDays(x, off) : [];
  const reasonBox = useRef<HTMLDialogElement>(null);
  const [reason, explain] = useState("");
  const patch = (delta: Partial<Plan>) => {
    edit({ ...x, ...delta });
    touch();
    say("");
  };
  const update = (e: Person, data: Partial<Person>) =>
    patch({ staff: staff.map((p) => (p.id === e.id ? { ...e, ...data } : p)) });
  const roster = (person: Person, action: RosterAction) => {
    if (action === "reissue") return;
    setTeam((current) =>
      action === "block"
        ? current.filter((p) => p.id !== person.id)
        : [...current.filter((p) => p.id !== person.id), person],
    );
    edit((plan) => changeRoster(plan, person, action));
    say("");
  };
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  };
  const commit = async (action: Action, payload: unknown = {}) => {
    await save(x, me, action, payload);
    await refresh(
      action === "draft"
        ? 0
        : action === "request" && !admin
          ? m === home
            ? 4
            : 5
          : undefined,
    );
  };
  const [checked, setChecked] = useState<{
    plan: Plan;
    result: ReturnType<typeof checkResult>;
  }>();
  const pre = async (x: Plan) => {
    if (preflight(x).state !== "necessary") return false;
    try {
      if (preview === "unknown")
        throw Error("시간 내에 판정하지 못했습니다. 다시 시도하세요.");
      await solve(x, true);
      setChecked({ plan: x, result: checkResult(null) });
      return true;
    } catch (error) {
      setChecked({ plan: x, result: checkResult(error) });
      return false;
    }
  };
  const schedule = () =>
    run(async () => {
      if (draft && !confirm("현재 초안을 새 편성으로 바꿀까요?")) return;
      await commit("draft", await solve(x));
    });
  const buttons = admin ? (
    <div className="actions">
      {x.phase === "open" ? (
        <button
          className="primary"
          onClick={() =>
            confirm("휴무 신청을 마감할까요?") && run(() => commit("close"))
          }
        >
          신청 마감
        </button>
      ) : (
        !published && (
          <>
            <button
              className={draft ? "outline" : "primary"}
              onClick={schedule}
            >
              <Sparkles />
              {draft ? "다시 편성" : "자동 편성"}
            </button>
            {draft &&
              (dirty ? (
                <button
                  className="primary"
                  onClick={() => run(() => commit("draft", off))}
                >
                  초안 저장
                </button>
              ) : (
                <button
                  disabled={!!broken.length}
                  className="primary"
                  onClick={() =>
                    short.length
                      ? reasonBox.current?.showModal()
                      : confirm(
                          "검토한 근무표를 직원에게 공개할까요? 공개 후에는 잠깁니다.",
                        ) && run(() => commit("publish"))
                  }
                >
                  <Send />
                  확정 및 공개
                </button>
              ))}
          </>
        )
      )}
    </div>
  ) : null;
  return (
    <fieldset disabled={busy}>
      {busy && (
        <p className="note">처리 중입니다. 이 화면을 잠시 유지해 주세요.</p>
      )}
      {notice && (
        <p role="status" className="note">
          {notice}
        </p>
      )}
      <dialog
        ref={reasonBox}
        className="staff-dialog"
        aria-label="인원 부족 상태로 공개"
      >
        <div className="split">
          <h2>인원이 부족한 날이 있어요</h2>
          <button aria-label="닫기" onClick={() => reasonBox.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          {short
            .map(
              (d) =>
                `${d}일 근무 ${x.staff.filter((e) => !off[e.id]?.includes(d)).length}명, 최소 ${needed(x, d)}명`,
            )
            .join(" / ")}
        </p>
        <label>
          그대로 공개하는 사유 (관리자만 볼 수 있습니다)
          <input
            maxLength={240}
            value={reason}
            onChange={(e) => explain(e.target.value)}
          />
        </label>
        <button
          className="primary wide"
          disabled={!reason.trim()}
          onClick={() => {
            reasonBox.current?.close();
            void run(() => commit("publish", { reason }));
          }}
        >
          사유를 남기고 공개
        </button>
      </dialog>
      {!admin && page === 1 && (
        <button className="back" onClick={() => go(4)}>
          <ChevronLeft />
          홈으로
        </button>
      )}
      {admin && page === 0 && (
        <div className="switch roster-tabs">
          {(
            [
              ["roster", "근무표"],
              ["requests", "신청 현황"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              className={tab === key ? "chosen" : ""}
              onClick={() => tab !== key && open(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {admin && page === 2 && db && (
        <div className="switch roster-tabs">
          {(
            [
              ["staff", "직원 명단"],
              ["links", "링크와 QR"],
              ...(operator ? [["admins", "관리자"] as const] : []),
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={(sub ?? "staff") === key}
              className={(sub ?? "staff") === key ? "chosen" : ""}
              onClick={() => (sub ?? "staff") !== key && open(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {admin && page === 3 && setup && (
        <p className="lead">설정을 마치면 직원이 휴무를 신청할 수 있어요.</p>
      )}
      {admin && page === 4 ? (
        <AdminHome
          plan={x}
          today={today()}
          go={go}
          schedule={schedule}
          waiting={Object.values(state.waiting ?? {}).reduce(
            (a, b) => a + b,
            0,
          )}
        />
      ) : admin && page === 6 ? (
        <ChangeRequests
          plan={x}
          today={today()}
          waiting={state.waiting}
          see={see}
          decide={(payload) => run(() => commit("decide", payload))}
          fix={(payload) => run(() => commit("urgent", payload))}
        />
      ) : admin && page === 3 ? (
        <Conditions
          plan={x}
          patch={patch}
          revision={revision}
          revise={(next) => {
            revise(next);
            if (next && next !== x) touch();
          }}
          result={checked}
          verify={(x) =>
            run(async () => {
              await pre(x);
            })
          }
          finish={(x) =>
            run(async () => {
              if (x.phase === "setup" && x.end < today())
                throw Error("신청 종료일이 지났습니다. 날짜를 변경하세요.");
              if (
                (await pre(x)) &&
                confirm(
                  x.phase === "setup"
                    ? "근무 조건을 저장하고 지정한 기간에 신청을 받을까요?"
                    : "기존 휴무 신청은 기록에 남기고 변경된 근무 조건을 적용할까요?",
                )
              )
                await commit(x.phase === "setup" ? "open" : "conditions", x);
            })
          }
        />
      ) : page === 2 && admin && db && sub === "links" ? (
        <StaffLinks onChange={roster} />
      ) : page === 2 && operator && sub === "admins" ? (
        <Admins />
      ) : page === 2 && admin ? (
        <div className="card config">
          <div className="split">
            <h2>이 달 참여 직원 {staff.length}명</h2>
            {db && <StaffForm setup={setup} onAdd={(e) => roster(e, "add")} />}
          </div>
          <p>
            {setup
              ? "변경한 내용은 운영 설정에서 근무 조건 설정을 완료할 때 함께 저장됩니다."
              : "휴무 신청을 받기 시작한 달은 참여 직원을 바꿀 수 없습니다."}
          </p>
          <fieldset disabled={!setup}>
            {staff.map((e) => (
              <StaffRow
                key={e.id}
                person={e}
                locked={!setup}
                save={(next) => update(e, next)}
                remove={() => patch({ staff: staff.filter((v) => v !== e) })}
              />
            ))}
            {setup &&
              team
                .filter((e) => !staff.some((a) => e.id === a.id))
                .map((e) => (
                  <button
                    key={e.id}
                    onClick={() => patch({ staff: [...staff, e] })}
                  >
                    <Plus />
                    {e.name} 참여
                  </button>
                ))}
            {local && setup && (
              <div className="flex">
                <input
                  placeholder="직원 이름"
                  value={newName}
                  onChange={(e) => setName(e.target.value)}
                />
                <button
                  className="outline"
                  disabled={!newName.trim()}
                  onClick={() => {
                    patch({
                      staff: [
                        ...staff,
                        {
                          name: newName.trim(),
                          id: crypto.randomUUID(),
                          role: "staff",
                          quota: 8,
                        },
                      ],
                    });
                    setName("");
                  }}
                >
                  직원 추가
                </button>
              </div>
            )}
          </fieldset>
          <button className="primary" onClick={() => go(3)}>
            운영 설정으로
            <ArrowRight />
          </button>
        </div>
      ) : page === 4 ? (
        <StaffHome plan={x} me={me} today={today()} go={go} />
      ) : page === 5 ? (
        <MyRequests
          plan={x}
          me={me}
          today={today()}
          go={go}
          swap={(payload) => run(() => commit("swap", payload))}
        />
      ) : page === 1 ? (
        <RequestFlow
          plan={x}
          me={me}
          today={today()}
          step={sub === undefined ? undefined : Number(sub)}
          go={(n) => open(String(n))}
          editing={!admin}
          r={r}
          set={(r) => {
            request(r);
            touch();
          }}
          submit={(r) => run(() => commit("request", r))}
        />
      ) : admin && tab === "requests" && !setup ? (
        <RequestStatus
          plan={x}
          progress={requestProgress(x)}
          noReason={operator ? "사유는 관리자만 볼 수 있습니다" : "사유 없음"}
          actions={has ? null : buttons}
          fix={
            published
              ? undefined
              : (employee, day, on) =>
                  run(() => commit("fix", { employee, day, on }))
          }
        />
      ) : admin && (!has || tab === "requests") ? (
        <section className="card empty">
          <CalendarDays />
          <h2>
            {setup
              ? "아직 휴무 신청을 받지 않아요"
              : "아직 편성된 근무표가 없습니다"}
          </h2>
          <button
            className="primary"
            onClick={() => (setup ? go(3) : open("requests"))}
          >
            {setup ? "운영 설정으로" : "신청 현황 보기"}
          </button>
        </section>
      ) : (
        <Roster
          plan={x}
          admin={admin}
          me={me}
          actions={buttons}
          edit={
            admin && draft
              ? (off) => {
                  patch({ off });
                  mark(true);
                }
              : undefined
          }
        />
      )}
    </fieldset>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
