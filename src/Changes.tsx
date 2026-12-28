import { useRef, useState } from "react";
import { ArrowLeftRight, Siren, X } from "lucide-react";
import {
  datestr,
  days,
  isAway,
  issues,
  needed,
  shortDate,
  swapDays,
  swapFits,
  swapOpen,
  swapped,
  urgent,
  type Plan,
  type Swap,
  type Urgent,
} from "./domain";
import "./changes.css";

const states = { wait: "승인 대기", ok: "승인", no: "반려" };
const nameOf = (x: Plan, id?: string) =>
  x.staff.find((e) => e.id === id)?.name ?? "직원";
const on = (x: Plan, d: number) => shortDate(datestr(x.month, d));

function SwapText({ plan: x, swap: s }: { plan: Plan; swap: Swap }) {
  return (
    <div className="swap-text">
      <div>
        <b>{nameOf(x, s.from)}</b>
        <span>
          {on(x, s.give)} 휴무 → {on(x, s.take)} 휴무
        </span>
      </div>
      <div>
        <b>{nameOf(x, s.to)}</b>
        <span>
          {on(x, s.take)} 휴무 → {on(x, s.give)} 휴무
        </span>
      </div>
    </div>
  );
}
function UrgentText({ plan: x, item: c }: { plan: Plan; item: Urgent }) {
  return (
    <div className="swap-text">
      {c.absent && (
        <div>
          <b>{nameOf(x, c.absent)}</b>
          <span>
            {on(x, c.day)} 근무 → 쉼
            {c.charged !== undefined &&
              (c.charged ? ", 월 휴무에서 차감" : ", 결근으로 기록")}
          </span>
        </div>
      )}
      {c.cover && (
        <div>
          <b>{nameOf(x, c.cover)}</b>
          <span>{on(x, c.day)} 쉼 → 근무</span>
        </div>
      )}
    </div>
  );
}
function History({ plan: x }: { plan: Plan }) {
  const done = [
    ...(x.swaps ?? [])
      .filter((s) => s.status !== "wait")
      .map((s) => ({ at: s.done ?? s.at, swap: s, item: null })),
    ...(x.changes ?? []).map((c) => ({ at: c.at, swap: null, item: c })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (!done.length) return <p>아직 바뀐 내용이 없습니다.</p>;
  return done.map(({ at, swap, item }, i) => (
    <div className="change-row" key={i}>
      <small>
        {shortDate(at)} {swap ? "교환 " + states[swap.status] : "긴급 수정"}
      </small>
      {swap ? (
        <SwapText plan={x} swap={swap} />
      ) : (
        <UrgentText plan={x} item={item!} />
      )}
      {(swap ?? item)!.reason && <p>사유: {(swap ?? item)!.reason}</p>}
    </div>
  ));
}

// 직원: 내 휴무일과 동료의 휴무일을 맞바꾸는 요청
export function StaffSwaps({
  plan: x,
  me,
  today,
  submit,
}: {
  plan: Plan;
  me: string;
  today: string;
  submit: (s: { to: string; give: number; take: number; memo: string }) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [give, setGive] = useState(0),
    [to, setTo] = useState(""),
    [take, setTake] = useState(0),
    [memo, write] = useState(""),
    [agreed, agree] = useState(false);
  if (x.phase !== "published")
    return (
      <section className="card panel">
        <h2>휴무 교환</h2>
        <p>근무표가 확정되면 동료와 휴무일을 바꿀 수 있습니다.</p>
      </section>
    );
  const waiting = (x.swaps ?? []).filter((s) => s.status === "wait");
  const mine = (x.off[me] ?? []).filter(
    (d) =>
      swapOpen(x, d, today) &&
      !waiting.some((s) => s.from === me && s.give === d),
  );
  const theirs = (id: string) =>
    (x.off[id] ?? []).filter(
      (d) =>
        swapOpen(x, d, today) &&
        swapFits(x, { from: me, to: id, give, take: d }),
    );
  const people = give ? x.staff.filter((e) => theirs(e.id).length) : [];
  const ready = give && to && take && theirs(to).includes(take);
  return (
    <>
      <section className="card panel">
        <h2>휴무 교환</h2>
        <p>
          동료와 먼저 이야기한 뒤 요청하세요. 관리자가 승인하면 근무표가
          바뀝니다. 휴무일 {swapDays(x)}일 전까지 요청할 수 있습니다.
        </p>
        {mine.length ? (
          <button
            className="primary"
            onClick={() => dialog.current?.showModal()}
          >
            <ArrowLeftRight />
            교환 요청하기
          </button>
        ) : (
          <p>지금 교환할 수 있는 휴무일이 없습니다.</p>
        )}
        <dialog ref={dialog} className="swap-form" aria-label="휴무 교환 요청">
          <div className="split">
            <h2>휴무 교환 요청</h2>
            <button aria-label="닫기" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!ready || !agreed) return;
              dialog.current?.close();
              submit({ to, give, take, memo });
            }}
          >
            <label>
              내 휴무일
              <select
                value={give}
                onChange={(e) => {
                  setGive(+e.target.value);
                  setTo("");
                  setTake(0);
                }}
              >
                <option value={0}>날짜 선택</option>
                {mine.map((d) => (
                  <option key={d} value={d}>
                    {on(x, d)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              바꿀 동료
              <select
                value={to}
                disabled={!give}
                onChange={(e) => {
                  setTo(e.target.value);
                  setTake(0);
                }}
              >
                <option value="">직원 선택</option>
                {people.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              동료의 휴무일
              <select
                value={take}
                disabled={!to}
                onChange={(e) => setTake(+e.target.value)}
              >
                <option value={0}>날짜 선택</option>
                {to &&
                  theirs(to).map((d) => (
                    <option key={d} value={d}>
                      {on(x, d)}
                    </option>
                  ))}
              </select>
            </label>
            {!!give && !people.length && (
              <p>이날과 바꿀 수 있는 동료가 없습니다.</p>
            )}
            {ready ? (
              <SwapText
                plan={x}
                swap={{
                  id: "",
                  status: "wait",
                  at: "",
                  from: me,
                  to,
                  give,
                  take,
                }}
              />
            ) : null}
            <label>
              메모 (선택)
              <input
                maxLength={240}
                value={memo}
                placeholder="관리자에게 전할 말"
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <label className="agree">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => agree(e.target.checked)}
              />
              동료와 이야기해 서로 동의했습니다
            </label>
            <button className="primary" disabled={!ready || !agreed}>
              요청 보내기
            </button>
          </form>
        </dialog>
      </section>
      <section className="card panel">
        <h2>내 교환과 변경 내역</h2>
        {waiting.map((s) => (
          <div className="change-row" key={s.id}>
            <small>교환 승인 대기</small>
            <SwapText plan={x} swap={s} />
          </div>
        ))}
        <History plan={x} />
      </section>
    </>
  );
}

// 관리자: 교환 승인과 반려, 긴급 수정, 변경 이력
export function ChangeRequests({
  plan: x,
  today,
  waiting = {},
  see,
  decide,
  fix,
}: {
  plan: Plan;
  today: string;
  waiting?: Record<string, number>;
  see: (month: string) => void;
  decide: (payload: { id: string; ok: boolean; reason?: string }) => void;
  fix: (payload: Urgent) => void;
}) {
  const others = Object.entries(waiting).filter(([m]) => m !== x.month);
  const waits = (x.swaps ?? []).filter((s) => s.status === "wait");
  const [refusing, refuse] = useState<Swap>(),
    [why, explain] = useState("");
  const refusal = useRef<HTMLDialogElement>(null);
  const open = x.phase === "published";
  return (
    <>
      {others.map(([m, n]) => (
        <button className="card other-month" key={m} onClick={() => see(m)}>
          {Number(m.slice(5))}월에 처리할 요청 {n}건이 있습니다. 보러 가기
        </button>
      ))}
      <section className="card panel">
        <div className="split">
          <h2>
            휴무 교환 요청 <em>{waits.length}</em>
          </h2>
          <small>직원이 보낸 요청</small>
        </div>
        {!open ? (
          <p>근무표를 확정하면 교환 요청과 긴급 수정을 처리할 수 있습니다.</p>
        ) : !waits.length ? (
          <p>처리할 요청이 없습니다.</p>
        ) : null}
        {waits.map((s) => {
          const fits =
            swapFits(x, s) &&
            datestr(x.month, Math.min(s.give, s.take)) >= today;
          const before = issues(x, x.off);
          const added = fits
            ? issues(x, swapped(x, s)).filter((i) => !before.includes(i))
            : [];
          return (
            <div className="change-row" key={s.id}>
              <small>{shortDate(s.at)} 요청</small>
              <SwapText plan={x} swap={s} />
              {s.memo && <p>메모: {s.memo}</p>}
              {!fits ? (
                <p className="warn">
                  날짜가 지났거나 근무표가 바뀌어 승인할 수 없습니다. 사유를
                  적어 반려하세요.
                </p>
              ) : added.length ? (
                <p className="warn">
                  승인하면 어긋나는 조건: {added.join(", ")}
                </p>
              ) : (
                <p>날짜별 근무 인원은 그대로입니다.</p>
              )}
              <div className="flex">
                <button
                  className="primary"
                  disabled={!fits}
                  onClick={() =>
                    confirm("교환을 승인하고 근무표를 바꿀까요?") &&
                    decide({ id: s.id, ok: true })
                  }
                >
                  승인
                </button>
                <button
                  className="outline"
                  onClick={() => {
                    refuse(s);
                    refusal.current?.showModal();
                  }}
                >
                  반려
                </button>
              </div>
            </div>
          );
        })}
      </section>
      {open && (
        <section className="card panel">
          <div className="split">
            <h2>긴급 수정</h2>
            <UrgentEdit plan={x} today={today} submit={fix} />
          </div>
          <p>
            갑자기 못 나오는 직원이 생겼을 때 관리자가 직원 요청 없이 근무표를
            바로 바꿉니다.
          </p>
        </section>
      )}
      {open && (
        <section className="card panel">
          <h2>변경 이력</h2>
          <History plan={x} />
        </section>
      )}
      <dialog ref={refusal} className="staff-dialog" aria-label="교환 반려">
        <div className="split">
          <h2>교환 반려</h2>
          <button aria-label="닫기" onClick={() => refusal.current?.close()}>
            <X />
          </button>
        </div>
        <label>
          반려 사유 (두 직원에게 보입니다)
          <input
            maxLength={240}
            value={why}
            onChange={(e) => explain(e.target.value)}
          />
        </label>
        <button
          className="primary wide"
          disabled={!why.trim()}
          onClick={() => {
            refusal.current?.close();
            decide({ id: refusing!.id, ok: false, reason: why });
          }}
        >
          반려하기
        </button>
      </dialog>
    </>
  );
}

function UrgentEdit({
  plan: x,
  today,
  submit,
}: {
  plan: Plan;
  today: string;
  submit: (payload: Urgent) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [day, pick] = useState(
      today.startsWith(x.month) ? Number(today.slice(8)) : 1,
    ),
    [absent, setAbsent] = useState(""),
    [charged, charge] = useState(false),
    [cover, setCover] = useState(""),
    [reason, explain] = useState("");
  const working = x.staff.filter((e) => !isAway(x, e.id, day)),
    resting = x.staff.filter((e) => isAway(x, e.id, day));
  const change: Urgent = {
    at: today,
    day,
    ...(absent ? { absent, charged } : {}),
    ...(cover ? { cover } : {}),
    reason,
  };
  const next = { ...x, ...urgent(x, change) };
  const count = x.staff.filter((e) => !isAway(next, e.id, day)).length;
  return (
    <>
      <button className="outline" onClick={() => dialog.current?.showModal()}>
        <Siren />
        근무표 바꾸기
      </button>
      <dialog ref={dialog} className="staff-dialog" aria-label="긴급 수정">
        <div className="split">
          <h2>긴급 수정</h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <label>
          날짜
          <select
            value={day}
            onChange={(e) => {
              pick(+e.target.value);
              setAbsent("");
              setCover("");
            }}
          >
            {days(x.month).map((d) => (
              <option key={d} value={d}>
                {on(x, d)}
              </option>
            ))}
          </select>
        </label>
        <label>
          쉬게 할 직원
          <select value={absent} onChange={(e) => setAbsent(e.target.value)}>
            <option value="">없음</option>
            {working.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        {absent && (
          <label>
            월 휴무 처리
            <select
              value={charged ? "yes" : "no"}
              onChange={(e) => charge(e.target.value === "yes")}
            >
              <option value="no">차감하지 않고 결근으로 기록</option>
              <option value="yes">월 휴무에서 차감</option>
            </select>
          </label>
        )}
        <label>
          대신 근무할 직원
          <select value={cover} onChange={(e) => setCover(e.target.value)}>
            <option value="">없음</option>
            {resting.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          사유 (관리자만 볼 수 있습니다)
          <input
            maxLength={240}
            value={reason}
            onChange={(e) => explain(e.target.value)}
          />
        </label>
        <p className={count < needed(x, day) ? "warn" : ""} role="status">
          바꾸면 {on(x, day)} 근무 {count}명, 최소 {needed(x, day)}명
          {count < needed(x, day) && ". 인원이 부족하지만 반영할 수 있습니다."}
        </p>
        <button
          className="primary wide"
          disabled={!reason.trim() || (!absent && !cover)}
          onClick={() => {
            dialog.current?.close();
            submit(change);
          }}
        >
          근무표에 반영
        </button>
      </dialog>
    </>
  );
}
