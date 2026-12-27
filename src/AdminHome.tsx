import {
  ArrowRight,
  CalendarDays,
  Users,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { workflow, preflight, type Plan, type checkResult } from "./domain";

export function AdminHome({
  plan,
  today,
  go,
}: {
  plan: Plan;
  today: string;
  go: (page: number) => void;
}) {
  const current = workflow(plan, today);
  const missing = plan.staff.filter((p) => !plan.requests[p.id]);
  const intake = current.key === "open" || current.key === "expired";
  return (
    <section className="card admin-home">
      <div className="home-lead">
        <div>
          <strong>지금 할 일</strong>
          <h2>{current.title}</h2>
          <p>
            {plan.phase === "setup"
              ? "참여 직원과 최소 근무 인원을 정하고 편성 가능 여부를 확인하세요."
              : intake
                ? `참여 직원 ${plan.staff.length}명 중 ${plan.staff.length - missing.length}명이 제출했습니다.`
                : current.key === "ready"
                  ? plan.start + "부터 직원이 휴무를 신청할 수 있습니다."
                  : current.key === "draft"
                    ? "신청 반영 결과와 근무 조건을 확인한 뒤 공개하세요."
                    : current.key === "closed"
                      ? "신청 원본은 보존되며 공개 전까지 초안은 관리자에게만 보입니다."
                      : "근무표에서 날짜별 출근·휴무 명단을 확인할 수 있습니다."}
          </p>
          <button className="primary" onClick={() => go(current.page)}>
            {current.button}
            <ArrowRight />
          </button>
        </div>
        <div className="home-month" aria-hidden="true">
          <CalendarDays />
          <b>{Number(plan.month.slice(5))}월</b>
        </div>
      </div>
      {intake && (
        <p className="missing-list">
          <b>미신청 {missing.length}명</b>{" "}
          {missing.map((p) => p.name).join(" · ") || "모두 제출했습니다."}
        </p>
      )}
      <div className="home-links">
        <button onClick={() => go(2)}>
          <Users />
          참여 직원 {plan.staff.length}명<ArrowRight />
        </button>
        <button onClick={() => go(3)}>
          <CalendarDays />
          {plan.phase === "setup"
            ? "신청 기간 설정"
            : plan.start + " ~ " + plan.end}
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}

export function Conditions({
  plan,
  result,
}: {
  plan: Plan;
  result?: ReturnType<typeof checkResult>;
}) {
  const r = preflight(plan);
  const outcome = result ?? r;
  const invalid = r.state === "invalid";
  return (
    <section className="conditions">
      <h3>근무 조건 요약</h3>
      <p>
        참여 {plan.staff.length}명 · 매니저{" "}
        {plan.staff.filter((e) => e.role === "manager").length}명 · 하루 최소{" "}
        {plan.min}명 · 전원 출근 {plan.mandatory.length}일
      </p>
      <p>
        신청 기간　{plan.start || "미입력"} ~ {plan.end || "미입력"}
      </p>
      <div className="capacity">
        {[
          ["필요", r.required],
          ["확보", r.available],
          [r.margin < 0 ? "부족" : "여유", Math.abs(r.margin)],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>
              {invalid ? "—" : value} <small>인일</small>
            </b>
          </div>
        ))}
      </div>
      <strong role="status" className={"outcome " + outcome.state}>
        {plan.phase !== "setup" && outcome.state === "necessary"
          ? "근무 조건 저장 완료 · 접수가 시작된 달은 수정할 수 없습니다."
          : outcome.message}
      </strong>
      {!invalid && (
        <div className="requirements">
          {r.checks.map((c) => (
            <div key={c.label} className={c.ok ? "pass" : "fail"}>
              {c.ok ? <CheckCircle2 /> : <AlertCircle />}
              <span>
                {c.label} · {c.ok ? "통과" : c.help}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
