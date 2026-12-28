import { useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  LockKeyhole,
  Rows3,
  Table2,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  crowdedDays,
  days,
  dow,
  issues,
  needed,
  quotaOff,
  requestProgress,
  roleNames,
  weeks,
  type Off,
  type Person,
  type Plan,
} from "./domain";
import "./roster.css";

const labels = ["월", "화", "수", "목", "금", "토", "일"];
type View = "table" | "calendar" | "list";
type Props = {
  plan: Plan;
  admin: boolean;
  me: string;
  actions?: ReactNode;
  edit?: (off: Off) => void;
};

function Table({
  plan: x,
  admin,
  me,
  shown,
  staff,
  hot,
  open,
}: Omit<Props, "actions" | "edit"> & {
  shown: number[];
  staff: Person[];
  hot: number[];
  open: (d: number) => void;
}) {
  const working = (d: number) =>
    x.staff.filter((e) => !x.off[e.id]?.includes(d));
  const mark = (d: number) =>
    (dow(x.month, d) > 5 ? "weekend " : "") +
    (dow(x.month, d) === 1 && d !== shown[0] ? "week-start " : "") +
    (hot.includes(d) ? "hot " : "") +
    (x.mandatory.includes(d) ? "all-work " : "");
  return (
    <div className="roster-scroll" tabIndex={0} aria-label="직원별 근무표">
      <table className="roster-table">
        <thead>
          <tr>
            <th scope="col">직원</th>
            {shown.map((d) => (
              <th
                scope="col"
                key={d}
                className={mark(d)}
                data-weekday={dow(x.month, d)}
              >
                <button
                  aria-label={
                    d + "일 상세" + (hot.includes(d) ? ", 신청 몰림" : "")
                  }
                  onClick={() => open(d)}
                >
                  <b>{d}</b>
                  <span>
                    {labels[dow(x.month, d) - 1]}
                    {hot.includes(d) && <TriangleAlert />}
                  </span>
                </button>
              </th>
            ))}
            <th scope="col">월 합계</th>
          </tr>
        </thead>
        <tbody>
          {staff.map((e) => {
            const off = x.off[e.id] ?? [];
            // 직원에게는 본인의 신청 반영 여부만 표시한다.
            const asked =
              admin || e.id === me ? (x.requests[e.id]?.dates ?? []) : [];
            return (
              <tr key={e.id}>
                <th scope="row">
                  {e.name} <small>{roleNames[e.role]}</small>
                </th>
                {shown.map((d) => {
                  const rest = off.includes(d),
                    wanted = asked.includes(d);
                  return (
                    <td
                      key={d}
                      className={mark(d)}
                      title={rest && wanted ? "신청한 휴무" : undefined}
                      onClick={() => open(d)}
                    >
                      {rest ? (
                        <i className="rest">휴</i>
                      ) : wanted ? (
                        <i className="unmet">미반영</i>
                      ) : null}
                    </td>
                  );
                })}
                <td className="total">
                  {admin && e.role === "part"
                    ? "출 " + (days(x.month).length - off.length)
                    : "휴 " + off.length + (admin ? "/" + e.quota : "")}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{admin ? "근무/최소" : "근무 인원"}</th>
            {shown.map((d) => {
              const n = working(d).length;
              return (
                <td
                  key={d}
                  className={
                    mark(d) + (admin && n < needed(x, d) ? "violation" : "")
                  }
                >
                  {admin ? n + "/" + needed(x, d) : n}
                </td>
              );
            })}
            <td />
          </tr>
          {admin && (
            <tr>
              <th scope="row">매니저</th>
              {shown.map((d) => {
                const n = working(d).filter((e) => e.role === "manager").length;
                return (
                  <td key={d} className={mark(d) + (n ? "" : "violation")}>
                    {n}
                  </td>
                );
              })}
              <td />
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}

export function Roster({ plan: x, admin, me, actions, edit }: Props) {
  const has = x.phase === "published" || (admin && x.phase === "draft");
  const [picked, show] = useState<View>("calendar");
  const view = picked === "table" && !has ? "calendar" : picked;
  const [weekly, setWeekly] = useState(innerWidth < 760);
  const [week, setWeek] = useState(0);
  const [filter, focus] = useState("");
  const [d, day] = useState(1);
  const dialog = useRef<HTMLDialogElement>(null);
  const m = x.month,
    ds = days(m),
    ws = weeks(m),
    { off, staff } = x;
  // 공개한 뒤에는 결과만 보여 준다.
  // 직원 응답에는 최소 인원이 없어 서버가 알려 준 날짜만 쓴다.
  const hot =
    x.phase === "published" ? [] : admin ? crowdedDays(x) : (x.crowded ?? []);
  const hotTag = (n: number) =>
    hot.includes(n) && (
      <small className="hotTag">
        <TriangleAlert />
        몰림
      </small>
    );
  const active = staff.filter((e) => !filter || filter === e.id);
  const requests = (e: Person) => x.requests[e.id]?.dates ?? [];
  const people = (n: number) =>
    staff.filter((e) => (has ? off[e.id] : requests(e))?.includes(n));
  const crowd = (n: number) => {
    const count =
      staff.filter((e) => requests(e).includes(n)).length + "명 신청";
    if (!admin) return count;
    const row = requestProgress(x).days.find((r) => r.day === n)!;
    return (
      `${count}, 휴무 가능 ${row.capacity}명` +
      (row.manager ? ", 매니저 모두 신청" : "")
    );
  };
  const all = staff.flatMap((e) => requests(e).map((n) => ({ e, n })));
  const missed = all.filter(({ e, n }) => !off[e.id]?.includes(n));
  const errors = admin && has ? issues(x, off) : [];
  const percent = all.length
    ? Math.round(100 * (1 - missed.length / all.length))
    : 0;
  const open = (n: number) => {
    day(n);
    dialog.current?.showModal();
  };
  const color = (e: Person) => "c" + (staff.indexOf(e) % 8);
  const chip = (e: Person) => (
    <span key={e.id} className={"chip " + color(e)}>
      {e.name}
    </span>
  );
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
            const mandatory = x.mandatory.includes(n);
            const listed = people(n).filter((e) => active.includes(e));
            return (
              <button
                key={i}
                className={
                  "cell " +
                  (mandatory ? "forced" : hot.includes(n) ? "hot" : "")
                }
                onClick={() => open(n)}
                aria-label={
                  n +
                  "일 " +
                  (hot.includes(n) ? "신청 몰림 " : "") +
                  listed.map((e) => e.name).join(" ")
                }
              >
                <span className="date">
                  {n}
                  {mandatory ? (
                    <LockKeyhole />
                  ) : has ? (
                    <small>{staff.length - people(n).length}명</small>
                  ) : null}
                </span>
                {mandatory && <small className="forcedTag">전원 출근</small>}
                {hotTag(n)}
                <div className="chips">
                  {listed.slice(0, 4).map(chip)}
                  {listed.length > 4 && <small>+{listed.length - 4}</small>}
                </div>
              </button>
            );
          },
        )}
      </div>
    </div>
  );
  const list = (
    <div className="roster">
      {ds.map((n) => (
        <button key={n} onClick={() => open(n)}>
          <b>
            {n}일 ({labels[dow(m, n) - 1]})
          </b>
          <div className="chips">
            {people(n)
              .filter((e) => active.includes(e))
              .map(chip)}
          </div>
          {hotTag(n)}
          <small>
            {has
              ? staff.length - people(n).length + "명 근무"
              : people(n).length + "명 신청"}
          </small>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
  const views = [
    ["table", "표", Table2],
    ["calendar", "달력", LayoutGrid],
    ["list", "목록", Rows3],
  ] as const;
  return (
    <div className={"workspace " + (view === "table" ? "full" : "")}>
      <section className="card board">
        <div className="toolbar">
          <div className="flex">
            <div className="switch">
              {views
                .filter(([key]) => has || key !== "table")
                .map(([key, label, Icon]) => (
                  <button
                    key={key}
                    aria-pressed={view === key}
                    className={view === key ? "chosen" : ""}
                    onClick={() => show(key)}
                  >
                    <Icon />
                    {label}
                  </button>
                ))}
            </div>
            {view === "table" && (
              <div className="switch">
                {[false, true].map((w) => (
                  <button
                    key={String(w)}
                    aria-pressed={weekly === w}
                    className={weekly === w ? "chosen" : ""}
                    onClick={() => setWeekly(w)}
                  >
                    {w ? "주 단위" : "월 전체"}
                  </button>
                ))}
              </div>
            )}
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
          {actions}
        </div>
        {view === "table" && weekly && (
          <div className="week-move">
            <button
              aria-label="이전 주"
              disabled={!week}
              onClick={() => setWeek(week - 1)}
            >
              <ChevronLeft />
            </button>
            <b>
              {ws[week][0]}일 ~ {ws[week].at(-1)}일
            </b>
            <button
              aria-label="다음 주"
              disabled={week === ws.length - 1}
              onClick={() => setWeek(week + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        {view === "table" ? (
          <Table
            plan={x}
            admin={admin}
            me={me}
            shown={weekly ? ws[week] : ds}
            staff={active}
            hot={hot}
            open={open}
          />
        ) : view === "list" ? (
          list
        ) : (
          calendar
        )}
        {view === "table" ? (
          <div className="legend table-legend">
            <span>
              <i className="rest" />
              휴무
            </span>
            <span>
              <i className="unmet" />
              휴무 신청 미반영
            </span>
            <span>
              <i className="all-work" />
              전원 출근일
            </span>
            {!!hot.length && (
              <span>
                <i className="hot" />
                신청이 몰린 날짜
              </span>
            )}
            {admin && <span className="danger">빨간 숫자는 인원 부족</span>}
          </div>
        ) : (
          <div className="legend">
            <span>
              <i />
              {has ? "휴무 직원" : "휴무 신청자"}
            </span>
            {has && <span>오른쪽 숫자는 근무 인원</span>}
            {!!hot.length && (
              <span className="hotTag">
                <TriangleAlert />
                신청이 몰린 날짜
              </span>
            )}
            <span>
              <LockKeyhole />
              전원 출근
            </span>
          </div>
        )}
      </section>
      <aside>
        {has && admin && (
          <>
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
                <p className="warn">{errors.join(", ")}</p>
              ) : (
                <div className="ok">
                  <CheckCircle2 />
                  필수 근무 조건 충족
                </div>
              )}
            </section>
            {!!hot.length && (
              <section className="card panel">
                <h2>
                  신청이 몰린 날짜 <em>{hot.length}</em>
                </h2>
                {hot.map((n) => (
                  <button className="item" key={n} onClick={() => open(n)}>
                    <b>
                      {n}일 ({labels[dow(m, n) - 1]})
                    </b>
                    <span>{crowd(n)}</span>
                    <ChevronRight />
                  </button>
                ))}
              </section>
            )}
            <section className="card panel">
              <h2>
                휴무 신청 미반영 <em>{missed.length}</em>
              </h2>
              {missed.map(({ e, n }) => (
                <button className="item" key={e.id + n} onClick={() => open(n)}>
                  <i className={color(e)}>{e.name[0]}</i>
                  <b>{e.name}</b>
                  <span>
                    {n}일 ({labels[dow(m, n) - 1]})
                  </span>
                  <ChevronRight />
                </button>
              ))}
              {!missed.length && <p>확인할 항목이 없습니다.</p>}
            </section>
          </>
        )}
        <section className="card panel">
          <h2>
            {has ? "직원별 휴무" : "직원별 신청"}{" "}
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
              <small>{roleNames[e.role]}</small>
              <span>
                {(has ? off[e.id] : requests(e))?.length ?? 0}
                {admin || e.id === me ? " / " + quotaOff(x, e) : ""}일
              </span>
            </button>
          ))}
        </section>
      </aside>
      <dialog ref={dialog}>
        <div className="split">
          <h2>
            {Number(m.slice(5))}월 {d}일 {has ? "근무표" : "휴무 신청"}
          </h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          {admin && "최소 " + needed(x, d) + "명 근무 "}
          {x.mandatory.includes(d) && "(전원 출근)"}
        </p>
        {hot.includes(d) && (
          <p className="hot-note">
            <TriangleAlert />
            신청이 몰린 날짜예요. {crowd(d)}
          </p>
        )}
        {staff.map((e) => (
          <div key={e.id} className="item">
            {chip(e)}
            <small>
              {requests(e).includes(d)
                ? "신청 " + (x.requests[e.id].notes[d] || "")
                : ""}
            </small>
            {has && (
              <button
                disabled={!edit}
                className={off[e.id]?.includes(d) ? "active" : ""}
                onClick={() => {
                  const mine = off[e.id] ?? [];
                  edit?.({
                    ...off,
                    [e.id]: mine.includes(d)
                      ? mine.filter((n) => n !== d)
                      : [...mine, d].sort((a, b) => a - b),
                  });
                }}
              >
                {off[e.id]?.includes(d) ? "휴무" : "근무"}
              </button>
            )}
          </div>
        ))}
        {edit && <p>근무나 휴무를 눌러 수정한 후 초안을 저장하세요.</p>}
        <button
          className="primary wide"
          onClick={() => dialog.current?.close()}
        >
          확인
        </button>
      </dialog>
    </div>
  );
}
