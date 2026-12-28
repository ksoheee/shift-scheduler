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
import { StaffForm, StaffLinks, Login, Connect } from "./accounts";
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
} from "lucide-react";
import {
  shift,
  initial,
  sample,
  workflow,
  preflight,
  checkResult,
  changeRoster,
  issues,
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
const stages = {
  setup: "설정 중",
  open: "신청 접수",
  closed: "신청 마감",
  draft: "검토 중",
  published: "공개 완료",
};
// 화면 번호: 0 근무표(직원 캘린더), 1 휴무 신청, 2 직원 관리, 3 운영 설정, 4 홈, 5 내 요청
const tabs = ["근무표", "휴무 신청", "직원 관리", "운영 설정", "홈", "내 요청"];
const icons = [
  CalendarDays,
  ClipboardList,
  Users,
  Settings2,
  House,
  ClipboardList,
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
    let live = true;
    const show = (s: State) => {
      if (live) set(s);
    };
    set(null);
    err("");
    unsaved.current = false;
    if (who && !invite)
      (picked
        ? load(picked, who).then(show)
        : loadHome(who).then(({ month, state }) => {
            if (live) setHome(month);
            show(state);
          })
      ).catch((e) => live && err(e.message));
    return () => {
      live = false;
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
  const page =
    state && !(admin ? [4, 0, 2, 3, 1] : [4, 0, 1, 5]).includes(selected)
      ? 4
      : selected;
  const menu = !admin && page === 1 ? 4 : page;
  const nav = (
    <div className="nav">
      {(admin ? [4, 0, 2, 3, 1] : [4, 0, 5]).map((i) => {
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
          </button>
        );
      })}
    </div>
  );
  return (
    <>
      <header>
        <div className="bar">
          <Brand />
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
                    ? "관리자"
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
            key={m + who + v}
            state={state}
            m={m}
            page={page}
            go={go}
            sub={sub}
            open={(sub) => open({ sub })}
            home={home}
            touch={() => {
              unsaved.current = true;
            }}
            refresh={() => {
              // 공개한 뒤에도 보던 달에 머문다.
              open({ month: m }, "replace");
              reload();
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
  touch: () => void;
  refresh: () => void;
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
  touch,
  refresh,
  busy,
  wait,
}: Props) {
  const { admin, me } = state;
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
  const { off, staff } = x;
  const errors = admin && has ? issues(x, off) : [];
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
    if (action === "draft") go(0);
    if (action === "request" && !admin) go(m === home ? 4 : 5);
    refresh();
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
                  disabled={!!errors.length}
                  className="primary"
                  onClick={() =>
                    confirm(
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
        <AdminHome plan={x} today={today()} go={go} schedule={schedule} />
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
      ) : page === 2 && admin ? (
        <div className="card config">
          {db && <StaffForm setup={setup} onAdd={(e) => roster(e, "add")} />}
          <h2>이 달 참여 직원 {staff.length}명</h2>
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
        <MyRequests plan={x} me={me} today={today()} go={go} />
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
          actions={has ? null : buttons}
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
