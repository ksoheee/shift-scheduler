import { useRef, useState, type ReactNode } from "react";
import { Bell, TriangleAlert, X } from "lucide-react";
import {
  days,
  dow,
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
};
export function RequestStatus({ plan: x, progress, actions }: Props) {
  const [day, select] = useState<number | null>(null);
  const [who, person] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const { missing, submitted, days: rows } = progress;
  const crowded = rows.filter((r) => r.excess);
  const isCrowded = (d: number) => crowded.some((r) => r.day === d);
  const closed = x.phase !== "open";
  const month = Number(x.month.slice(5));
  const message =
    month + "월 휴무 신청을 " + x.end + "까지 개인 링크에서 제출해 주세요.";
  function show(d: number | null) {
    select(d);
    person(null);
    setFeedback("");
    dialog.current?.showModal();
  }
  function showPerson(id: string) {
    show(null);
    person(id);
  }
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
        <div className="intake-tools">
          {!closed && !!missing.length && (
            <button className="outline" onClick={() => show(null)}>
              <Bell />
              미신청자 알림
            </button>
          )}
          {actions}
        </div>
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
              {r.manager && (
                <small>
                  매니저가 모두 신청했어요. 최소 1명은 근무해야 해요.
                </small>
              )}
            </button>
          ))}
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
                    month + "월 " + d + "일 신청 " + (row?.count ?? 0) + "명"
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
              : day
                ? dateLabel(x.month, day) + " 신청자"
                : "미신청자 알림"}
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
                <span>{x.requests[chosen.id].notes[d] || "사유 없음"}</span>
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
                    {x.requests[p.id].notes[day] || "사유 없음"}
                  </p>
                ))
            ) : (
              <p>이날은 신청이 없습니다.</p>
            )}
          </>
        ) : (
          <>
            <p>{missing.map((p) => p.name).join(", ")}</p>
            <p>{message}</p>
            <p>자동 발송되지 않습니다. 안내문을 복사해 전달해 주세요.</p>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message);
                  setFeedback("복사했습니다.");
                } catch {
                  setFeedback("안내문을 직접 선택해 복사해 주세요.");
                }
              }}
            >
              안내문 복사
            </button>
            <p role="status">{feedback}</p>
          </>
        )}
      </dialog>
    </div>
  );
}
