import { useRef, useState, type ReactNode } from "react";
import { TriangleAlert, X } from "lucide-react";
import {
  days,
  dow,
  fixedDays,
  needed,
  roleNames,
  shortDate,
  type Plan,
  type requestProgress,
} from "./domain";
import { today } from "./store";
import { quotaText } from "./StaffRow";
import "./intake.css";

const weekdays = " 월화수목금토일";
function dateLabel(month: string, day: number) {
  return (
    Number(month.slice(5)) + "/" + day + "(" + weekdays[dow(month, day)] + ")"
  );
}
type Props = {
  plan: Plan;
  progress: ReturnType<typeof requestProgress>;
  actions: ReactNode;
  noReason: string;
  fix?: (employee: string, day: number, on: boolean) => void;
};
export function RequestStatus({
  plan: x,
  progress,
  actions,
  noReason,
  fix,
}: Props) {
  const [day, select] = useState<number | null>(null);
  const [who, person] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const { missing, submitted, days: rows } = progress;
  const crowded = rows.filter((r) => r.excess);
  const isCrowded = (d: number) => crowded.some((r) => r.day === d);
  const closed = x.phase !== "open";
  function show(d: number | null) {
    select(d);
    person(null);
    dialog.current?.showModal();
  }
  function showPerson(id: string) {
    show(null);
    person(id);
  }
  const pins = x.staff.flatMap((p) =>
    (x.requests[p.id]?.must ?? [])
      .filter((d) => !x.mandatory.includes(d))
      .map((d) => ({ p, d, on: fixedDays(x, p.id).includes(d) })),
  );
  const chosen = x.staff.find((p) => p.id === who);
  const count = (
    <h2>
      {submitted} / {x.staff.length}명 제출
    </h2>
  );
  if (!closed && today() < x.start)
    return (
      <section className="card panel">
        <h2>휴무 신청 시작 전입니다</h2>
        {x.start} ~ {x.end}
      </section>
    );
  const detail = rows.find((r) => r.day === day);
  return (
    <div className="request-progress">
      <section className="card panel intake-summary">
        <div>
          <strong>
            {closed
              ? "신청 마감, 직원이 낸 원본"
              : "신청 받는 중, " + shortDate(x.end) + " 마감"}
          </strong>
          {count}
          <div className="intake-names">
            미신청 {missing.length}명{" "}
            {missing.map((p) => (
              <span key={p.id}>{p.name}</span>
            ))}
          </div>
        </div>
        <div className="intake-tools">{actions}</div>
      </section>
      {!!crowded.length && (
        <section className="card panel intake-warning">
          <h2>
            <TriangleAlert size={18} /> 신청이 몰린 날짜 {crowded.length}일
          </h2>
          <div className="intake-cols">
            <span>날짜</span>
            <span>신청</span>
            <span>쉴 수 있는 인원</span>
            <span>초과</span>
          </div>
          {crowded.map((r) => (
            <button
              key={r.day}
              className="intake-cols overbook-row"
              onClick={() => show(r.day)}
            >
              <b>{dateLabel(x.month, r.day)}</b>
              <span>{r.count}명</span>
              <span>{r.capacity}명</span>
              <b>+{r.excess}명</b>
            </button>
          ))}
        </section>
      )}
      {!!pins.length && (
        <section className="card panel">
          <h2>꼭 쉬어야 한다고 표시한 날</h2>
          <p>
            고정하면 자동 편성이 반드시 휴무로 넣고, 나머지 휴무를 월 횟수에
            맞춰 정합니다.
          </p>
          {pins.map(({ p, d, on }) => {
            const left =
              x.staff.length -
              pins.filter((o) => o.d === d && (o.on || o.p === p)).length;
            return (
              <div className="pin-row" key={p.id + d}>
                <b>
                  {p.name} {dateLabel(x.month, d)}
                </b>
                <span>{x.requests[p.id].notes[d] || noReason}</span>
                {fix ? (
                  <button
                    className={on ? "outline" : "primary"}
                    aria-label={`${p.name} ${d}일 ${on ? "고정 해제" : "고정"}`}
                    onClick={() => fix(p.id, d, !on)}
                  >
                    {on ? "고정 해제" : "고정"}
                  </button>
                ) : (
                  on && <strong>고정됨</strong>
                )}
                {left < needed(x, d) && (
                  <p className="warn">
                    {on ? "" : "고정하면 "}
                    근무 {left}명으로 최소 {needed(x, d)}명보다 적습니다.
                  </p>
                )}
              </div>
            );
          })}
          {fix && x.phase === "draft" && (
            <p>고정을 바꾼 뒤에는 근무표에서 다시 편성을 눌러 주세요.</p>
          )}
        </section>
      )}
      <div className="intake-caption">
        직원이 제출한 원본입니다. 신청 사유는 관리자만 볼 수 있어요.
      </div>
      <div className="intake-grid">
        <section className="card">
          <h2>직원별 신청</h2>
          <table>
            <thead>
              <tr>
                <th>직원</th>
                <th>상태</th>
                <th>선호 요일</th>
                <th>신청 날짜</th>
              </tr>
            </thead>
            <tbody>
              {x.staff.map((p) => {
                const r = x.requests[p.id];
                return (
                  <tr key={p.id}>
                    <td>
                      <b>{p.name}</b>
                      <small>
                        {roleNames[p.role]}, {quotaText(p)}
                      </small>
                    </td>
                    <td>
                      {r ? <b className="intake-done">제출</b> : "미신청"}
                    </td>
                    <td>{r?.pref.map((n) => weekdays[n]).join(", ") || "—"}</td>
                    <td>
                      {r?.dates.length ? (
                        <div className="date-count">
                          <span>
                            {r.dates.length}일
                            {r.dates.some(isCrowded) && (
                              <TriangleAlert
                                size={14}
                                aria-label="신청이 몰린 날짜 포함"
                              />
                            )}
                          </span>
                          <button
                            aria-label={p.name + " 신청 상세보기"}
                            onClick={() => showPerson(p.id)}
                          >
                            상세보기
                          </button>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <section className="card board">
          <h2>날짜별 신청 인원</h2>
          <div className="intake-days">
            {[...weekdays.trim()].map((w) => (
              <span key={w}>{w}</span>
            ))}
            {days(x.month).map((d) => {
              const row = rows.find((r) => r.day === d);
              return (
                <button
                  key={d}
                  style={{ gridColumn: dow(x.month, d) }}
                  className={row?.excess ? "intake-hot" : ""}
                  aria-label={
                    Number(x.month.slice(5)) +
                    "월 " +
                    d +
                    "일 신청 " +
                    (row?.count ?? 0) +
                    "명"
                  }
                  onClick={() => show(d)}
                >
                  <b>{d}</b>
                  {row && (
                    <strong>
                      {row.excess ? "⚠ " : ""}
                      {row.count}명
                    </strong>
                  )}
                  <small>
                    {x.mandatory.includes(d) ? "전원" : "최소 " + needed(x, d)}
                  </small>
                </button>
              );
            })}
          </div>
        </section>
      </div>
      <dialog ref={dialog}>
        <div className="intake-summary">
          <h2>
            {chosen
              ? chosen.name + "님의 휴무 신청"
              : day && dateLabel(x.month, day) + " 신청자"}
          </h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {chosen ? (
          <ul className="person-dates">
            {x.requests[chosen.id].dates.map((d) => (
              <li key={d}>
                <b>{dateLabel(x.month, d)}</b>
                <span>{x.requests[chosen.id].notes[d] || noReason}</span>
                {isCrowded(d) && <em>신청 몰림</em>}
              </li>
            ))}
          </ul>
        ) : day ? (
          <>
            <p>
              {x.mandatory.includes(day)
                ? "전원 출근일"
                : "최소 근무 " + needed(x, day) + "명"}
              , 휴무 가능{" "}
              {detail?.capacity ??
                Math.max(0, x.staff.length - Math.max(1, needed(x, day)))}
              명
            </p>
            {detail ? (
              x.staff
                .filter((p) => x.requests[p.id]?.dates.includes(day))
                .map((p) => (
                  <p className="applicant" key={p.id}>
                    <b>
                      {p.name} ({roleNames[p.role]})
                    </b>{" "}
                    {x.requests[p.id].notes[day] || noReason}
                  </p>
                ))
            ) : (
              <p>이날은 신청이 없습니다.</p>
            )}
          </>
        ) : null}
      </dialog>
    </div>
  );
}
