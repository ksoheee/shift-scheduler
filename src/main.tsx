import { Conditions } from "./Conditions";
import { History } from "./History";
import { Roster } from "./Roster";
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
  demoMonth,
  resetDemo,
} from "./store";
import { Accounts, Login, Connect } from "./accounts";
import { useState, useEffect } from "react";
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
  Trash2,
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
  roleNames,
  type Plan,
  type RequestData,
  type Person,
} from "./domain";
import { db, local, load, save, today, type State, type Action } from "./store";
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
function App() {
  const [recovery, recover] = useState(false);
  const [who, user] = useState(local ? "admin" : session ? "staff" : "");
  useEffect(() => {
    if (!db || session || invite) return;
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") recover(true);
      if (event === "SIGNED_OUT") {
        recover(false);
        set(null);
        go(4);
      }
      user(s?.user.id || "");
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const [m, month] = useState(
    local ? demoMonth : shift(today().slice(0, 7), 1),
  );
  const [v, refresh] = useState(0);
  const [state, set] = useState<State | null>(null),
    [error, err] = useState("");
  const [selected, go] = useState(4);
  const [busy, wait] = useState(false);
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
    set(null);
    err("");
    if (who && !invite)
      load(m, who)
        .then((s) => {
          if (live) set(s);
        })
        .catch((e) => live && err(e.message));
    return () => {
      live = false;
    };
  }, [who, m, v]);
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
    state && !admin && ![4, 0, 1, 5].includes(selected) ? 4 : selected;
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
                    set(null);
                    user(e.target.value);
                    go(4);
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
                location.reload();
              }}
            >
              처음부터
            </button>
            <small>가상 직원 8명 · 이 브라우저에만 저장</small>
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
            <button
              disabled={busy}
              aria-label="이전 달"
              onClick={() => {
                set(null);
                month(shift(m, -1));
              }}
            >
              <ChevronLeft />
            </button>
            <b>{nameMonth(m)}</b>
            <button
              disabled={busy}
              aria-label="다음 달"
              onClick={() => {
                set(null);
                month(shift(m, 1));
              }}
            >
              <ChevronRight />
            </button>
            <button disabled={busy} title="새로고침" onClick={reload}>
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
            refresh={reload}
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
  go: (i: number) => void;
  refresh: () => void;
  busy: boolean;
  wait: (b: boolean) => void;
};
function Workspace({ state, m, page, go, refresh, busy, wait }: Props) {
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
  const [tab, choose] = useState<"roster" | "requests" | "past">(
    has ? "roster" : "requests",
  );
  const { off, staff } = x;
  const errors = admin && has ? issues(x, off) : [];
  const patch = (delta: Partial<Plan>) => {
    edit({ ...x, ...delta });
    say("");
  };
  const update = (e: Person, data: Partial<Person>) =>
    patch({ staff: staff.map((p) => (p.id === e.id ? { ...e, ...data } : p)) });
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
    if (action === "request" && !admin) go(4);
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
              ["past", "지난 근무표"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              className={tab === key ? "chosen" : ""}
              onClick={() => choose(key)}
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
      ) : page === 2 && admin ? (
        <div className="card config">
          {page === 2 && db && (
            <Accounts
              setup={setup}
              onChange={(person, action) => {
                if (action === "reissue") return;
                setTeam((current) =>
                  action === "block"
                    ? current.filter((p) => p.id !== person.id)
                    : [...current.filter((p) => p.id !== person.id), person],
                );
                edit((plan) => changeRoster(plan, person, action));
                say("");
              }}
            />
          )}
          <h2>
            {page === 2
              ? `월별 참여 직원 · ${staff.length}명`
              : "월별 운영 조건"}
          </h2>
          {setup && (
            <p>설정과 직원 변경은 검증 후 접수 설정 시 함께 저장됩니다.</p>
          )}
          {!setup && <p>접수를 시작한 달의 참여 직원은 변경할 수 없습니다.</p>}
          <fieldset disabled={!setup}>
            {staff.map((e) => (
              <div className="staffrow" key={e.id}>
                <b>{e.name}</b>
                <select
                  aria-label="직책"
                  value={e.role}
                  onChange={(ev) =>
                    update(e, {
                      role: ev.target.value as Person["role"],
                      quota: ev.target.value === "part" ? 3 : 8,
                    })
                  }
                >
                  {Object.entries(roleNames).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <label>
                  {e.role === "part" ? "주 출근" : "월 휴무"}{" "}
                  <input
                    type="number"
                    min="0"
                    value={e.quota}
                    onChange={(ev) => update(e, { quota: +ev.target.value })}
                  />
                </label>
                <button
                  title="월 참여 제외"
                  onClick={() => patch({ staff: staff.filter((v) => v !== e) })}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            {team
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
            {local && (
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
            <button className="primary" onClick={() => go(3)}>
              운영 설정으로
              <ArrowRight />
            </button>
          </fieldset>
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
          editing={!admin}
          r={r}
          set={request}
          submit={(r) => run(() => commit("request", r))}
        />
      ) : admin && tab === "past" ? (
        <History month={m} />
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
            onClick={() => (setup ? go(3) : choose("requests"))}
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
