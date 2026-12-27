import { Conditions } from "./Conditions";
import { History, Changes } from "./History";
import "./conditions.css";
import { AdminHome } from "./AdminHome";
import { invite, session, staffKey, tour, preview } from "./store";
import { Accounts, Login, Connect } from "./accounts";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  CalendarClock,
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Check,
  Users,
  Settings2,
  RefreshCw,
  LogOut,
  X,
  Send,
  Sparkles,
  CalendarCheck2,
  ClipboardList,
  TriangleAlert,
  CheckCircle2,
  ArrowRight,
  LayoutGrid,
  Rows3,
  ChevronDown,
  Plus,
  Trash2,
  LockKeyhole,
} from "lucide-react";
import {
  changeRoster,
  days,
  shift,
  initial,
  sample,
  dow,
  needed,
  issues,
  workflow,
  preflight,
  checkResult,
  solve,
  empty,
  conflicts,
  requestProgress,
  quotaOff,
  roleNames,
  type Plan,
  type RequestData,
  type Person,
} from "./domain";
import { db, local, load, save, today, type State, type Action } from "./store";
import "@fontsource-variable/noto-sans-kr";
import "./style.css";
import "./admin.css";
const labels = ["월", "화", "수", "목", "금", "토", "일"];
const stages = {
  setup: "설정 중",
  open: "신청 접수",
  closed: "신청 마감",
  draft: "검토 중",
  published: "공개 완료",
};
const tabs = [
  "근무표",
  "휴무 신청",
  "직원 관리",
  "근무 조건",
  "홈",
  "변경 요청",
  "지난 근무표",
];
const icons = [
  CalendarDays,
  ClipboardList,
  Users,
  Settings2,
  House,
  ArrowLeftRight,
  CalendarClock,
];
const toggle = (a: number[], d: number) =>
  a.includes(d) ? a.filter((i) => i !== d) : [...a, d].sort((a, b) => a - b);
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
    local
      ? tour && (preview === "setup" || preview === "open")
        ? "2027-01"
        : "2026-12"
      : shift(today().slice(0, 7), 1),
  );
  const [v, refresh] = useState(0);
  const [state, set] = useState<State | null>(null),
    [error, err] = useState("");
  const [selected, go] = useState(tour ? (preview === "setup" ? 3 : 0) : 4);
  const page = selected === 4 && state && !state.admin ? 0 : selected;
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
  const nav = (
    <div className="nav">
      {(admin ? [4, 0, 5, 6, 2] : [0, 1]).map((i) => {
        const t = tabs[i];
        const Icon = icons[i];
        return (
          <button
            disabled={busy}
            className={
              (admin && (page === 3 || page === 1) ? 0 : page) === i
                ? "active"
                : ""
            }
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
                    go(e.target.value === "admin" ? 4 : 0);
                  }}
                >
                  <option value="admin">관리자</option>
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
        {tour && (
          <div className="demo-jump">
            <label>
              체험할 단계{" "}
              <select
                aria-label="체험할 단계"
                value={preview}
                disabled={busy}
                onChange={(e) => {
                  location.search = "?tour=" + e.target.value;
                }}
              >
                <option value="setup">근무 조건</option>
                <option value="open">휴무 신청</option>
                <option value="draft">편성 초안</option>
                <option value="published">확정 근무표</option>
              </select>
            </label>
            <small>가상 직원 8명 · 이 브라우저에만 저장</small>
          </div>
        )}
        <div className="heading">
          <div className="flex">
            <h1>
              {page === 3
                ? state?.plan && state.plan.phase !== "setup"
                  ? "근무 조건"
                  : "근무 조건 정하기"
                : tabs[page]}
            </h1>
            {page < 5 && page !== 3 && admin && !state?.plan && (
              <span className="stage">조건 설정</span>
            )}
            {page < 5 && page !== 3 && state?.plan && (
              <span className={"stage " + state.plan.phase}>
                {admin
                  ? workflow(state.plan, date).label
                  : stages[state.plan.phase]}
              </span>
            )}
          </div>
          {page < 5 && (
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
          )}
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
  const [d, day] = useState(0),
    [list, layout] = useState(false),
    [filter, focus] = useState("");
  const [notice, say] = useState(""),
    [dirty, mark] = useState(false),
    [newName, setName] = useState("");
  const dayInKorea = today();
  useEffect(() => {
    if (x.phase === "open" && dayInKorea > x.end)
      edit((p) => ({ ...p, phase: "closed" }));
  }, [dayInKorea, x.end, x.phase]);
  const dialog = useRef<HTMLDialogElement>(null);
  const ds = days(m),
    draft = x.phase === "draft",
    published = x.phase === "published",
    setup = x.phase === "setup",
    isReq = page === 1,
    has = published || (admin && draft);
  const participates = x.staff.some((e) => e.id === me);
  const canApply =
    participates &&
    x.phase === "open" &&
    today() >= x.start &&
    today() <= x.end;
  const off = x.off,
    staff = x.staff;
  const active = staff.filter((e) => !filter || filter === e.id);
  const requests = (e: Person) =>
    me === e.id ? r : x.requests[e.id] || empty();
  const rests = (n: number) => staff.filter((e) => off[e.id]?.includes(n));
  const asked = (n: number) =>
    staff.filter((e) => requests(e).dates.includes(n));
  const all = staff.flatMap((e) => requests(e).dates.map((n) => ({ e, n })));
  const missed = all.filter(({ e, n }) => !off[e.id]?.includes(n));
  const errors = admin && has ? issues(x, off) : [];
  const warnings = admin ? conflicts(x) : [];
  const percent = all.length
    ? Math.round(100 * (1 - missed.length / all.length))
    : 0;
  const patch = (delta: Partial<Plan>) => {
    edit({ ...x, ...delta });
    say("");
  };
  const update = (e: Person, data: Partial<Person>) =>
    patch({ staff: staff.map((p) => (p.id === e.id ? { ...e, ...data } : p)) });
  const open = (n: number) => {
    day(n);
    dialog.current?.showModal();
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
    if (action === "open" || action === "conditions") go(0);
    refresh();
  };
  const [checked, setChecked] = useState<{
    plan: Plan;
    result: ReturnType<typeof checkResult>;
  }>();
  const pre = async (x: Plan) => {
    if (preflight(x).state !== "necessary") return false;
    try {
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
  const self = staff.find((p) => p.id === me);
  const limit = self && self.role !== "part" ? self.quota : undefined;
  const selectDate = (n: number) => {
    if (x.mandatory.includes(n)) return;
    if (
      !r.dates.includes(n) &&
      limit !== undefined &&
      r.dates.length >= limit
    ) {
      say("월 휴무 " + limit + "일까지만 신청할 수 있습니다.");
      return;
    }
    const dates = toggle(r.dates, n);
    let notes = { ...r.notes };
    if (!dates.includes(n)) delete notes[n];
    request({ ...r, dates, notes });
    say("");
  };
  const color = (e: Person) => "c" + (staff.indexOf(e) % 8);
  const chip = (e: Person) => (
    <span key={e.id} className={"chip " + color(e)}>
      {e.name}
    </span>
  );
  const buttons =
    admin && !isReq ? (
      <div className="actions">
        {setup ? (
          <button className="primary" onClick={() => go(3)}>
            근무 조건 설정
            <ArrowRight />
          </button>
        ) : x.phase === "open" ? (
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
  const status = has && !isReq;
  const progress =
    admin && (x.phase === "open" || x.phase === "closed")
      ? requestProgress(x)
      : null;
  const details = (n: number) => (status ? rests(n) : asked(n));
  const calendar = (
    <div className="cal">
      <div className="week">
        {labels.map((l) => (
          <b key={l}>{l}</b>
        ))}
      </div>
      <div className="grid">
        {Array.from(
          { length: Math.ceil((ds.length + dow(m, 1) - 1) / 7) * 7 },
          (_, i) => {
            const n = i + 2 - dow(m, 1);
            if (n < 1 || n > ds.length)
              return <div className="blank" key={i} />;
            const mandatory = x.mandatory.includes(n),
              selected = isReq && r.dates.includes(n);
            const people = details(n).filter((e) => active.includes(e));
            return (
              <button
                key={i}
                className={
                  "cell " +
                  (selected ? "selected " : "") +
                  (mandatory ? "forced" : "")
                }
                disabled={isReq && canApply && mandatory}
                onClick={() => (isReq && canApply ? selectDate(n) : open(n))}
                aria-label={n + "일 " + people.map((e) => e.name).join(" ")}
              >
                <span className="date">
                  {n}
                  {mandatory ? (
                    <LockKeyhole />
                  ) : status ? (
                    <small>{staff.length - rests(n).length}명</small>
                  ) : warnings.includes(n) ? (
                    <TriangleAlert />
                  ) : null}
                </span>
                {mandatory && <small className="forcedTag">전원 출근</small>}
                <div className="chips">
                  {people.slice(0, 4).map(chip)}
                  {people.length > 4 && <small>+{people.length - 4}</small>}
                </div>
              </button>
            );
          },
        )}
      </div>
    </div>
  );
  const roster = (
    <div className="roster">
      {ds.map((n) => (
        <button key={n} onClick={() => open(n)}>
          <b>
            {n}일 ({labels[dow(m, n) - 1]})
          </b>
          <div className="chips">
            {details(n)
              .filter((e) => active.includes(e))
              .map(chip)}
          </div>
          <small>
            {status
              ? staff.length - rests(n).length + "명 근무"
              : asked(n).length + "명 신청"}
          </small>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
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
      {admin && (page === 0 || page === 1) && (
        <div className="month-nav">
          <button className="outline" onClick={() => go(3)}>
            근무 조건
          </button>
          <button className={isReq ? "chosen" : ""} onClick={() => go(1)}>
            휴무 신청
          </button>
          <button className={!isReq ? "chosen" : ""} onClick={() => go(0)}>
            {has ? "근무표 확인" : "신청 현황"}
          </button>
        </div>
      )}
      {admin && page === 4 ? (
        <AdminHome plan={x} today={today()} go={go} />
      ) : admin && page === 5 ? (
        <Changes />
      ) : admin && page === 6 ? (
        <History month={m} me={me} />
      ) : admin && page === 3 ? (
        <Conditions
          plan={x}
          patch={patch}
          result={checked}
          back={() => go(0)}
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
                if (action === "block" && filter === person.id) focus("");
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
              근무 조건으로
              <ArrowRight />
            </button>
          </fieldset>
        </div>
      ) : !admin && !published && !isReq ? (
        <div className="card empty">
          <CalendarDays />
          <h2>근무표 공개 전입니다</h2>
          <button className="primary" onClick={() => go(1)}>
            휴무 신청 확인
          </button>
        </div>
      ) : (
        <>
          <div className="workspace">
            <section className="card board">
              <div className="toolbar">
                <div className="flex">
                  <div className="switch">
                    <button
                      className={!list ? "chosen" : ""}
                      onClick={() => layout(false)}
                    >
                      <LayoutGrid />
                      달력
                    </button>
                    <button
                      className={list ? "chosen" : ""}
                      onClick={() => layout(true)}
                    >
                      <Rows3 />
                      목록
                    </button>
                  </div>
                  <select
                    aria-label="직원 필터"
                    value={filter}
                    onChange={(e) => focus(e.target.value)}
                  >
                    <option value="">전체 직원</option>
                    {staff.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </div>
                {buttons}
              </div>
              {list ? roster : calendar}
              <div className="legend">
                <span>
                  <i />
                  {status ? "휴무 직원" : "휴무 신청자"}
                </span>
                {status && <span>우측 숫자 · 근무 인원</span>}
                <span>
                  <LockKeyhole />
                  전원 출근
                </span>
              </div>
            </section>
            <aside>
              {status && admin && (
                <section className="card panel">
                  <div className="split">
                    <h2>편성 요약</h2>
                    <small>{staff.length}명</small>
                  </div>
                  <div className="summary">
                    <div
                      className="ring"
                      style={{
                        background:
                          "conic-gradient(#3164ed " + percent + "%,#eaf0ff 0)",
                      }}
                    >
                      <b>{all.length ? percent + "%" : "—"}</b>
                    </div>
                    <div>
                      <b>휴무 신청 반영률</b>
                      <p>
                        총 {all.length}건 중{" "}
                        <strong>{all.length - missed.length}건</strong> 반영
                      </p>
                    </div>
                  </div>
                  {errors.length ? (
                    <p className="warn">{errors.join(" · ")}</p>
                  ) : (
                    <div className="ok">
                      <CheckCircle2 />
                      필수 근무 조건 충족
                    </div>
                  )}
                </section>
              )}
              {isReq && participates && (
                <section className="card panel">
                  <h2>내 휴무 신청 · {r.dates.length}일</h2>
                  {self && (
                    <p>
                      {self.role === "part" ? "주 출근" : "월 휴무"}{" "}
                      {self.quota}일
                    </p>
                  )}
                  <p>
                    {x.start} ~ {x.end}
                  </p>
                  <p>
                    {canApply
                      ? "달력에서 날짜를 선택하세요."
                      : "현재 신청 기간이 아닙니다."}
                  </p>
                  <fieldset disabled={!canApply}>
                    <h3>선호 요일</h3>
                    <div className="prefs">
                      {labels.map((l, i) => (
                        <button
                          key={i}
                          className={r.pref.includes(i + 1) ? "active" : ""}
                          onClick={() =>
                            request({ ...r, pref: toggle(r.pref, i + 1) })
                          }
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    {r.dates.map((n) =>
                      x.mandatory.includes(n) ? (
                        <p key={n}>
                          {n}일 · 전원 출근으로 변경됨 (기존 신청 보존)
                        </p>
                      ) : (
                        <label className="reason" key={n}>
                          {n}일
                          <input
                            maxLength={240}
                            placeholder="사유 (선택 · 관리자만 조회)"
                            value={r.notes[n] || ""}
                            onChange={(e) =>
                              request({
                                ...r,
                                notes: { ...r.notes, [n]: e.target.value },
                              })
                            }
                          />
                        </label>
                      ),
                    )}
                    <button
                      className="primary wide"
                      onClick={() =>
                        run(async () => {
                          await commit("request", r);
                          alert("휴무 신청을 저장했습니다.");
                        })
                      }
                    >
                      신청 저장
                    </button>
                  </fieldset>
                </section>
              )}
              {progress && (
                <section className="card panel request-progress">
                  <h2>휴무 신청 현황</h2>
                  <div className="split">
                    <b>
                      제출 {progress.submitted} / {staff.length}명
                    </b>
                    <small>미신청 {progress.missing.length}명</small>
                  </div>
                  <progress
                    aria-label="휴무 신청 제출 인원"
                    max={staff.length || 1}
                    value={progress.submitted}
                  />
                  <p>
                    {progress.missing.length
                      ? "미신청 · " +
                        progress.missing.map((p) => p.name).join(", ")
                      : "모두 제출했습니다."}
                  </p>
                  <h3>
                    신청이 몰린 날 ·{" "}
                    {progress.days.filter((row) => row.excess > 0).length}일
                  </h3>
                  {progress.days.length ? (
                    <>
                      <div className="request-counts">
                        <span>날짜</span>
                        <span>신청</span>
                        <span>가능</span>
                        <span>초과</span>
                      </div>
                      {progress.days.map((row) => (
                        <button
                          key={row.day}
                          className="request-counts"
                          onClick={() => open(row.day)}
                        >
                          <b>{row.day}일</b>
                          <span>{row.count}명</span>
                          <span>{row.capacity}명</span>
                          <strong>
                            {row.excess ? row.excess + "명" : "–"}
                          </strong>
                          {row.manager && (
                            <small>매니저 1명 이상 근무 필요</small>
                          )}
                        </button>
                      ))}
                      <small>
                        가능 인원은 하루 최소 근무 인원 기준입니다. 초과
                        인원에는 매니저 조건도 반영됩니다.
                      </small>
                    </>
                  ) : (
                    <p>날짜를 지정한 신청이 없습니다.</p>
                  )}
                </section>
              )}
              {admin && !progress && (
                <section className="card panel">
                  <h2>
                    {status ? "미반영 신청" : "신청 충돌"}{" "}
                    <em>{status ? missed.length : warnings.length}</em>
                  </h2>
                  {status
                    ? missed.map(({ e, n }) => (
                        <button
                          className="item"
                          key={e.id + n}
                          onClick={() => open(n)}
                        >
                          <i className={color(e)}>{e.name[0]}</i>
                          <b>{e.name}</b>
                          <span>
                            {n}일 ({labels[dow(m, n) - 1]})
                          </span>
                          <ChevronRight />
                        </button>
                      ))
                    : warnings.map((n) => (
                        <button
                          className="item"
                          key={n}
                          onClick={() => open(n)}
                        >
                          <TriangleAlert />
                          {n}일 · {asked(n).length}명 신청
                          <ChevronRight />
                        </button>
                      ))}
                  {!(status ? missed : warnings).length && (
                    <p>확인할 항목이 없습니다.</p>
                  )}
                </section>
              )}
              <section className="card panel">
                <h2>
                  {status ? "직원별 휴무" : "직원별 신청"}{" "}
                  <small>{staff.length}명</small>
                </h2>
                {staff.map((e) => (
                  <button
                    className={"item " + (filter === e.id ? "highlight" : "")}
                    key={e.id}
                    onClick={() => focus(filter === e.id ? "" : e.id)}
                  >
                    <i className={color(e)}>{e.name[0]}</i>
                    <b>{e.name}</b>
                    {(admin || e.id === me) && (
                      <small>{roleNames[e.role]}</small>
                    )}
                    <span>
                      {status ? off[e.id]?.length : requests(e).dates.length}
                      {(admin || e.id === me) && " / " + quotaOff(x, e)}일
                    </span>
                  </button>
                ))}
              </section>
            </aside>
          </div>
        </>
      )}
      <dialog ref={dialog}>
        <div className="split">
          <h2>
            {Number(m.slice(5))}월 {d}일 · {status ? "근무표" : "휴무 신청"}
          </h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          {admin && "최소 " + needed(x, d) + "명 근무 "}
          {x.mandatory.includes(d) && "전원 출근"}
        </p>
        {staff.map((e) => (
          <div key={e.id} className="item">
            {chip(e)}
            <small>
              {requests(e).dates.includes(d)
                ? "신청 " + (requests(e).notes[d] || "")
                : ""}
            </small>
            {status && (
              <button
                disabled={!draft || !admin}
                className={off[e.id]?.includes(d) ? "active" : ""}
                onClick={() => {
                  patch({ off: { ...off, [e.id]: toggle(off[e.id], d) } });
                  mark(true);
                }}
              >
                {off[e.id]?.includes(d) ? "휴무" : "근무"}
              </button>
            )}
          </div>
        ))}
        {status && draft && (
          <p>근무·휴무를 눌러 수정한 후 초안을 저장하세요.</p>
        )}
        <button
          className="primary wide"
          onClick={() => dialog.current?.close()}
        >
          확인
        </button>
      </dialog>
    </fieldset>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
