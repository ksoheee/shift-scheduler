import { useState } from "react";
import { Heart, LockKeyhole } from "lucide-react";
import { Results } from "./StaffHome";
import {
  days,
  dow,
  fixedDays,
  workflow,
  type Plan,
  type RequestData,
} from "./domain";

const labels = ["월", "화", "수", "목", "금", "토", "일"];
const toggle = (a: number[], n: number) =>
  a.includes(n) ? a.filter((i) => i !== n) : [...a, n].sort((a, b) => a - b);
type Props = {
  plan: Plan;
  me: string;
  today: string;
  editing?: boolean;
  step?: number;
  go: (n: number) => void;
  r: RequestData;
  set: (r: RequestData) => void;
  submit: (r: RequestData) => void;
};
export function RequestFlow({
  plan: x,
  me,
  today,
  editing = false,
  step: chosen,
  go,
  r,
  set,
  submit,
}: Props) {
  const sent = x.requests[me];
  const step = chosen ?? (sent && !editing ? 0 : 1);
  const [notice, say] = useState("");
  const person = x.staff.find((e) => e.id === me);
  const month = Number(x.month.slice(5));
  const label = (d: number) => `${month}/${d}(${labels[dow(x.month, d) - 1]})`;
  const { key } = workflow(x, today);
  const names = (r: RequestData) =>
    r.pref.map((n) => labels[n - 1]).join(", ") || "선택 안 함";
  if (!person || key !== "open")
    return (
      <section className="card request-flow">
        <h2>
          {key === "setup"
            ? "아직 휴무 신청을 받지 않아요"
            : !person
              ? "이 달의 근무 대상이 아니에요"
              : key === "ready"
                ? "휴무 신청 시작 전이에요"
                : "휴무 신청이 마감됐어요"}
        </h2>
        <p>
          {key === "setup"
            ? "근무 조건 설정을 마치면 신청할 수 있습니다."
            : !person
              ? "이 달에 참여하는 직원만 휴무를 신청할 수 있습니다."
              : `신청 기간 ${x.start} ~ ${x.end}`}
        </p>
        {person && sent && (
          <>
            <p>선호 요일 {names(sent)}</p>
            <Results plan={x} me={me} />
          </>
        )}
      </section>
    );
  const limit = person.role === "part" ? undefined : person.quota;
  const others = (d: number) =>
    x.staff.filter((e) => e.id !== me && x.requests[e.id]?.dates.includes(d))
      .length;
  function pick(d: number) {
    if (!r.dates.includes(d) && limit !== undefined && r.dates.length >= limit)
      return say(`월 휴무 ${limit}일까지만 신청할 수 있습니다.`);
    const notes = { ...r.notes };
    delete notes[d];
    const must = (r.must ?? []).filter((n) => n !== d);
    set({ ...r, dates: toggle(r.dates, d), notes, must });
    say("");
  }
  const review = (r: RequestData) => (
    <dl>
      <div>
        <dt>선호 요일</dt>
        <dd>{names(r)}</dd>
      </div>
      <div>
        <dt>신청 날짜</dt>
        <dd>
          {r.dates.length
            ? r.dates.map((d) => (
                <div key={d}>
                  <b>{label(d)}</b> {r.must?.includes(d) && "꼭 쉬어야 함 "}
                  {fixedDays(x, me).includes(d) && "(고정됨) "}
                  {x.mandatory.includes(d)
                    ? "전원 출근으로 변경됨 (기존 신청 보존)"
                    : r.notes[d]}
                </div>
              ))
            : "선택 안 함"}
        </dd>
      </div>
    </dl>
  );
  return (
    <section className="card request-flow">
      <span className="step">
        {person.name}님 {step ? `${step} / 3` : "제출 완료"}
      </span>
      {step === 0 && (
        <>
          <h2>{month}월 휴무를 신청했어요</h2>
          <p>{x.end}까지 고칠 수 있습니다.</p>
          {review(sent)}
          {JSON.stringify(r) !== JSON.stringify(sent) && (
            <p role="status" className="note">
              고치던 내용이 있어요. 아직 제출하지 않았습니다.
            </p>
          )}
          <div className="flow-buttons">
            <button className="primary" onClick={() => go(1)}>
              신청 내용 고치기
            </button>
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <h2>선호 휴무 요일</h2>
          <div className="hint">
            <Heart />
            <div>
              <b>가능하면 쉬고 싶은 요일이에요</b>
              <p>
                여러 개를 고를 수 있어요. 특정 날짜 신청과 주차별 균등 분배보다
                나중에 반영되므로, 꼭 쉬어야 하는 날은 다음 단계에서 날짜로
                신청해 주세요.
              </p>
            </div>
          </div>
          <div className="weekday-picks">
            {labels.map((l, i) => (
              <button
                key={l}
                aria-pressed={r.pref.includes(i + 1)}
                onClick={() => set({ ...r, pref: toggle(r.pref, i + 1) })}
              >
                {l}
              </button>
            ))}
          </div>
          <small>선호 요일이 없으면 선택하지 않아도 돼요.</small>
          <div className="flow-buttons">
            <button className="primary" onClick={() => go(2)}>
              다음
            </button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <h2>쉬고 싶은 날짜</h2>
          <p>
            {limit === undefined
              ? "꼭 쉬어야 하는 날을 골라 주세요."
              : `월 휴무 ${limit}일 중 ${r.dates.length}일을 골랐어요.`}{" "}
            숫자는 다른 직원의 신청 인원이에요.
          </p>
          {notice && (
            <p role="status" className="note">
              {notice}
            </p>
          )}
          <div className="day-grid">
            {labels.map((l) => (
              <strong key={l}>{l}</strong>
            ))}
            {days(x.month).map((d) => {
              const mandatory = x.mandatory.includes(d);
              return (
                <button
                  key={d}
                  data-weekday={dow(x.month, d)}
                  style={
                    d === 1 ? { gridColumnStart: dow(x.month, 1) } : undefined
                  }
                  className={mandatory ? "must" : ""}
                  disabled={mandatory}
                  aria-pressed={!mandatory && r.dates.includes(d)}
                  aria-label={
                    d +
                    "일" +
                    (mandatory ? " 전원 출근" : ` ${others(d)}명 신청`)
                  }
                  onClick={() => pick(d)}
                >
                  <b>{d}</b>
                  <span>
                    {mandatory ? (
                      <>
                        <LockKeyhole />
                        전원
                      </>
                    ) : others(d) ? (
                      others(d) + "명"
                    ) : (
                      "\u00a0"
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {r.dates
            .filter((d) => !x.mandatory.includes(d))
            .map((d) => (
              <div className="reason" key={d}>
                {label(d)}
                <input
                  aria-label={label(d) + " 사유"}
                  maxLength={240}
                  placeholder="사유 (선택, 관리자만 조회)"
                  value={r.notes[d] || ""}
                  onChange={(e) =>
                    set({ ...r, notes: { ...r.notes, [d]: e.target.value } })
                  }
                />
                <label className="must-check">
                  <input
                    type="checkbox"
                    aria-label={label(d) + " 꼭 쉬어야 함"}
                    checked={!!r.must?.includes(d)}
                    onChange={() =>
                      set({ ...r, must: toggle(r.must ?? [], d) })
                    }
                  />
                  꼭 쉬어야 함
                </label>
              </div>
            ))}
          {!!r.dates.length && (
            <small>
              꼭 쉬어야 함으로 표시한 날은 관리자가 확인해 고정하면 반드시
              휴무가 됩니다.
            </small>
          )}
          <div className="flow-buttons">
            <button className="outline" onClick={() => history.back()}>
              이전
            </button>
            <button className="primary" onClick={() => go(3)}>
              다음
            </button>
          </div>
        </>
      )}
      {step === 3 && (
        <>
          <h2>신청 내용을 확인해 주세요</h2>
          {review(r)}
          <div className="flow-buttons">
            <button className="outline" onClick={() => history.back()}>
              이전
            </button>
            <button className="primary" onClick={() => submit(r)}>
              제출하기
            </button>
          </div>
        </>
      )}
    </section>
  );
}
