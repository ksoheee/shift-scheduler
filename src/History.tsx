import { useEffect, useState } from "react";
import { days, shift, type Plan } from "./domain";
import { load, local, tour } from "./store";

export function History({ month, me }: { month: string; me: string }) {
  const [selected, choose] = useState(tour ? "2026-12" : shift(month, -1));
  const [plan, set] = useState<Plan | null>(null),
    [message, note] = useState("조회 중…");
  useEffect(() => {
    let live = true;
    set(null);
    if (!selected) {
      note("연월을 선택하세요.");
      return;
    }
    note("조회 중…");
    load(selected, me)
      .then((s) => {
        if (!live) return;
        if (s.plan?.phase === "published") {
          set(s.plan);
          note("");
        } else note("이 달에는 확정된 근무표가 없습니다.");
      })
      .catch(() => {
        if (live) note("조회하지 못했습니다. 다시 시도하세요.");
      });
    return () => {
      live = false;
    };
  }, [selected, me]);
  return (
    <section className="card panel history">
      <label>
        조회할 월　
        <input
          type="month"
          value={selected}
          onChange={(e) => choose(e.target.value)}
        />
      </label>
      {message && <p role="status">{message}</p>}
      {plan && (
        <>
          <h2>확정 근무표 · {plan.staff.length}명</h2>
          {days(plan.month).map((d) => (
            <div key={d}>
              <b>{d}일</b>
              <span>
                휴무　
                {plan.staff
                  .filter((p) => plan.off[p.id]?.includes(d))
                  .map((p) => p.name)
                  .join(", ") || "없음"}
              </span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
export function Changes() {
  return (
    <section className="card panel history">
      <h2>변경 요청</h2>
      {local ? (
        <>
          <p>체험용 예시 · 실제 요청이 아닙니다.</p>
          <details>
            <summary>승인 대기　가상 직원 A ↔ 가상 직원 B</summary>
            <p>9일과 12일 휴무 교환 요청</p>
            <p>9일　A 휴무 → 근무 · B 근무 → 휴무</p>
            <p>12일　A 근무 → 휴무 · B 휴무 → 근무</p>
          </details>
        </>
      ) : null}
      <p>교환 신청과 승인·반려 기능은 준비 중입니다.</p>
    </section>
  );
}
