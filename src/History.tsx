import { useEffect, useState } from "react";
import { shift, type Plan } from "./domain";
import { Roster } from "./Roster";
import { load } from "./store";

export function History({ month }: { month: string }) {
  const [selected, choose] = useState(shift(month, -1));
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
    load(selected, "admin")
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
  }, [selected]);
  return (
    <>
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
      </section>
      {plan && <Roster key={plan.month} plan={plan} admin me="" />}
    </>
  );
}
