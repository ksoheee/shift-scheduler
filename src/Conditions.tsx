import { useRef, useState } from "react";
import {
  Check,
  LockKeyhole,
  Minus,
  Plus,
  X,
  AlertCircle,
  Pencil,
} from "lucide-react";
import {
  seasonChange,
  suggestMin,
  dailyChange,
  days,
  dow,
  needed,
  preflight,
  roleNames,
  shortDate,
  swapDays,
  type checkResult,
  type Plan,
} from "./domain";

const labels = ["월", "화", "수", "목", "금", "토", "일"];
function Counter({
  value,
  set,
  label,
  disabled = false,
}: {
  value: number;
  set: (n: number) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="counter">
      <button
        disabled={disabled || value <= 1}
        aria-label={label + " 감소"}
        onClick={() => set(value - 1)}
      >
        <Minus />
      </button>
      <input
        aria-label={label}
        disabled={disabled}
        type="number"
        min="1"
        step="1"
        value={value || ""}
        onChange={(e) => set(+e.target.value)}
      />
      <button
        disabled={disabled}
        aria-label={label + " 증가"}
        onClick={() => set(value + 1)}
      >
        <Plus />
      </button>
    </div>
  );
}
type Props = {
  plan: Plan;
  patch: (delta: Partial<Plan>) => void;
  // 신청을 받기 시작한 뒤 고치는 중인 조건. 다른 화면에 다녀와도 남는다.
  revision?: Plan;
  revise: (x?: Plan) => void;
  result?: { plan: Plan; result: ReturnType<typeof checkResult> };
  verify: (x: Plan) => void;
  finish: (x: Plan) => void;
};
export function Conditions({
  plan,
  patch: parentPatch,
  revision,
  revise,
  result,
  verify,
  finish,
}: Props) {
  const editing = plan.phase === "setup" || !!revision;
  const x = plan.phase === "setup" ? plan : (revision ?? plan);
  const patch = (delta: Partial<Plan>) =>
    plan.phase === "setup" ? parentPatch(delta) : revise({ ...x, ...delta });
  const season = x.season ?? "off";
  const suggestion = suggestMin(x);
  const r = preflight(x),
    invalid = r.state === "invalid",
    outcome = result?.plan === x ? result.result : r;
  const [day, pick] = useState(1),
    [value, set] = useState(x.min),
    [all, force] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const month = Number(x.month.slice(5));
  function open(n: number) {
    pick(n);
    set(x.overrides[n] ?? x.min);
    force(x.mandatory.includes(n));
    modal.current?.showModal();
  }
  const canCheck = r.state === "necessary";
  if (!editing) return <Summary plan={plan} edit={() => revise(plan)} />;
  return (
    <div className="condition-layout">
      <div className="condition-main">
        <section className="card">
          <div className="condition-title">
            <h2>최소 근무 인원</h2>
            <div className="switch">
              {(["peak", "off"] as const).map((key) => (
                <button
                  key={key}
                  aria-pressed={season === key}
                  className={season === key ? "chosen" : ""}
                  onClick={() => patch(seasonChange(x, key))}
                >
                  {key === "peak" ? "성수기" : "비수기"}
                </button>
              ))}
            </div>
          </div>
          <div className="count-line">
            하루에 최소{" "}
            <Counter
              label="최소 근무 인원"
              value={x.min}
              set={(n) => patch(seasonChange(x, season, n))}
            />
            명 근무
          </div>
          {Object.keys(x.overrides).length > 0 && (
            <small>
              기본 인원을 바꾸면 날짜별 인원도 함께 변경돼요. 전원 출근일은
              유지돼요.
            </small>
          )}
        </section>
        <section className="card">
          <h2>휴무 신청 기간</h2>
          <div className="date-range">
            <label>
              시작
              <input
                aria-label="신청 시작일"
                type="date"
                value={x.start}
                onChange={(e) => patch({ start: e.target.value })}
              />
            </label>
            <span>~</span>
            <label>
              마감
              <input
                aria-label="신청 종료일"
                type="date"
                value={x.end}
                onChange={(e) => patch({ end: e.target.value })}
              />
            </label>
          </div>
        </section>
        <section className="card">
          <h2>휴무 교환 마감</h2>
          <div className="count-line">
            휴무일{" "}
            <Counter
              label="교환 마감"
              value={swapDays(x)}
              set={(n) => patch({ swapDays: n })}
            />
            일 전까지 요청
          </div>
          <small>
            근무표를 확정한 뒤 직원끼리 휴무일을 바꿀 때 적용해요. 마감이 지나면
            관리자가 긴급 수정으로 바꿀 수 있어요.
          </small>
        </section>
        <section className="card">
          <div className="condition-title">
            <h2>날짜별 설정</h2>
            <small>
              날짜를 누르면 그날 최소 인원이나 전원 출근일을 바꿀 수 있어요.
            </small>
          </div>
          <div className="day-grid">
            {labels.map((l) => (
              <strong key={l}>{l}</strong>
            ))}
            {days(x.month).map((n) => {
              const mandatory = x.mandatory.includes(n),
                custom = x.overrides[n] !== undefined;
              return (
                <button
                  key={n}
                  data-weekday={dow(x.month, n)}
                  style={
                    n === 1 ? { gridColumnStart: dow(x.month, 1) } : undefined
                  }
                  className={mandatory ? "must" : custom ? "custom" : ""}
                  aria-label={
                    n + "일 " + (mandatory ? "전원 출근" : needed(x, n) + "명")
                  }
                  onClick={() => open(n)}
                >
                  <b>{n}</b>
                  <span>
                    {mandatory ? (
                      <>
                        <LockKeyhole />
                        전원
                      </>
                    ) : (
                      needed(x, n) + "명"
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {!!x.mandatory.length && (
            <p>
              전원 출근일　
              <b>{x.mandatory.map((n) => month + "/" + n).join(", ")}</b>
            </p>
          )}
        </section>
      </div>
      <aside className="condition-side">
        <section className="card conditions">
          <h2>편성 가능 여부</h2>
          <b className={"outcome " + outcome.state} role="status">
            {outcome.state === "necessary" ? (
              <>
                <Check />
                인원 조건을 충족해요
              </>
            ) : (
              outcome.message
            )}
          </b>
          <div className="capacity">
            {[
              ["필요 근무", r.required],
              ["확보 가능", r.available],
              [
                r.margin < 0 ? "부족" : "여유",
                r.margin > 0 ? "+" + r.margin : r.margin,
              ],
            ].map(([l, v]) => (
              <div key={l}>
                <b>{invalid ? "—" : v}</b>
                <small>{l} (인일)</small>
              </div>
            ))}
          </div>
          {!invalid && (
            <div className="requirements">
              {r.checks.map((c) => (
                <div className={c.ok ? "pass" : "fail"} key={c.label}>
                  {c.ok ? <Check /> : <AlertCircle />}
                  <span>
                    {c.label}
                    {!c.ok && ": " + c.help}
                  </span>
                </div>
              ))}
            </div>
          )}
          {suggestion !== null && (
            <button
              className="outline wide"
              onClick={() =>
                patch({
                  min: suggestion,
                  seasonMin: { ...x.seasonMin, [season]: suggestion },
                })
              }
            >
              하루 최소 {suggestion}명으로 조정
            </button>
          )}
          {canCheck && (
            <button className="outline wide" onClick={() => verify(x)}>
              사전 검증
            </button>
          )}
          {outcome.state === "necessary" && (
            <small className="check-note">
              인원 수로만 확인한 결과예요. 실제 편성이 되는지는 사전 검증으로
              확인해요.
            </small>
          )}
        </section>
        <section className="card">
          <button
            className="primary wide"
            disabled={!canCheck}
            onClick={() => finish(x)}
          >
            <Check />
            {x.phase === "setup"
              ? "근무 조건 설정 완료"
              : "근무 조건 변경 저장"}
          </button>
          <small>
            {x.phase === "setup"
              ? "편성을 검증한 뒤 신청 기간을 저장해요."
              : "기존 신청 기록은 유지됩니다. 마감된 신청은 다시 열리지 않습니다."}
          </small>
          {x.phase !== "setup" && (
            <button className="outline wide" onClick={() => revise(undefined)}>
              수정 취소
            </button>
          )}
        </section>
      </aside>
      <dialog
        ref={modal}
        aria-labelledby="exception-date"
        className="day-modal"
      >
        <div className="split">
          <h2 id="exception-date">
            {month}/{day}({labels[dow(x.month, day) - 1]})
          </h2>
          <button aria-label="닫기" onClick={() => modal.current?.close()}>
            <X />
          </button>
        </div>
        <label className="all-toggle">
          <span>
            <b>전원 출근일</b>
            <small>모든 직원이 근무해요.</small>
          </span>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => force(e.target.checked)}
          />
        </label>
        {all &&
          Object.values(x.requests).some((req) => req.dates.includes(day)) && (
            <p className="warn">
              이날의 기존 신청은 기록에 남고 전원 출근이 우선 적용됩니다.
            </p>
          )}
        <b>이날 최소 근무 인원</b>
        <div className="count-line">
          <Counter
            label="이날 최소 근무 인원"
            value={all ? x.staff.length : value}
            disabled={all}
            set={set}
          />
          명
          <button disabled={all} onClick={() => set(x.min)}>
            기본값 {x.min}명
          </button>
        </div>
        <div className="modal-end">
          <button
            className="primary"
            disabled={!all && (!Number.isInteger(value) || value < 1)}
            onClick={() => {
              patch(dailyChange(x, day, all ? x.min : value, all));
              modal.current?.close();
            }}
          >
            완료
          </button>
        </div>
      </dialog>
    </div>
  );
}

function Summary({ plan: x, edit }: { plan: Plan; edit: () => void }) {
  const r = preflight(x);
  const locked = x.phase === "draft" || x.phase === "published";
  const month = Number(x.month.slice(5));
  const roles = (["manager", "staff", "part"] as const)
    .map(
      (role) => [role, x.staff.filter((e) => e.role === role).length] as const,
    )
    .filter(([, n]) => n)
    .map(([role, n]) => roleNames[role] + " " + n)
    .join(", ");
  const custom = Object.entries(x.overrides).filter(
    ([d]) => !x.mandatory.includes(+d),
  );
  return (
    <section className="condition-summary">
      <div className="split">
        <p>
          {locked
            ? "자동 편성 후에는 근무 조건을 바꿀 수 없어요."
            : "자동 편성 전까지 수정할 수 있어요."}
        </p>
        {!locked && (
          <button className="outline" onClick={edit}>
            <Pencil />
            수정하기
          </button>
        )}
      </div>
      <dl className="card">
        <div>
          <dt>최소 근무 인원</dt>
          <dd>
            <b>하루 {x.min}명</b>{" "}
            <small>({x.season === "peak" ? "성수기" : "비수기"})</small>
            {custom.length > 0 && (
              <p>{custom.map(([d, n]) => `${month}/${d} ${n}명`).join(", ")}</p>
            )}
          </dd>
        </div>
        <div>
          <dt>전원 출근일</dt>
          <dd>
            <b>
              {x.mandatory.map((d) => month + "/" + d).join(", ") || "없음"}
            </b>
          </dd>
        </div>
        <div>
          <dt>휴무 신청 기간</dt>
          <dd>
            <b>
              {shortDate(x.start)} ~ {shortDate(x.end)}
            </b>
          </dd>
        </div>
        <div>
          <dt>휴무 교환 마감</dt>
          <dd>
            <b>휴무일 {swapDays(x)}일 전까지</b>
          </dd>
        </div>
        <div>
          <dt>근무 대상</dt>
          <dd>
            <b>{x.staff.length}명</b> <small>({roles})</small>
          </dd>
        </div>
        <div>
          <dt>편성 가능 여부</dt>
          <dd>
            <b className={r.state === "necessary" ? "good" : "fail"}>
              {r.state === "necessary"
                ? "편성할 수 있는 인원이에요"
                : r.message}
            </b>
            <p>
              필요 {r.required}인일, 확보 {r.available}인일
            </p>
          </dd>
        </div>
      </dl>
    </section>
  );
}
