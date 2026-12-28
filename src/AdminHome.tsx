import { ArrowLeftRight, ArrowRight, CalendarDays, Users } from "lucide-react";
import { shortDate, workflow, type Plan } from "./domain";

export function AdminHome({
  plan,
  today,
  go,
  schedule,
  waiting,
}: {
  plan: Plan;
  today: string;
  go: (page: number) => void;
  schedule: () => void;
  waiting: number;
}) {
  const current = workflow(plan, today);
  const missing = plan.staff.filter((p) => !plan.requests[p.id]);
  const closed = current.key === "closed" || current.key === "expired";
  const intake = current.key === "open" || current.key === "expired";
  return (
    <section className="card admin-home">
      <div className="home-lead">
        <div>
          <strong>지금 할 일</strong>
          <h2>
            {current.key === "ready"
              ? `휴무 신청은 ${shortDate(plan.start)}에 시작해요`
              : current.title}
          </h2>
          <p>
            {plan.phase === "setup"
              ? "참여 직원과 최소 근무 인원을 정하고 편성 가능 여부를 확인하세요."
              : intake
                ? `참여 직원 ${plan.staff.length}명 중 ${plan.staff.length - missing.length}명이 제출했습니다.`
                : current.key === "ready"
                  ? `신청 마감은 ${shortDate(plan.end)}이에요. 시작 전에 참여 직원과 근무 조건을 확인하세요.`
                  : current.key === "draft"
                    ? "신청 반영 결과와 근무 조건을 확인한 뒤 공개하세요."
                    : current.key === "closed"
                      ? "신청 원본은 보존되며 공개 전까지 초안은 관리자에게만 보입니다."
                      : "근무표에서 날짜별 출근과 휴무 명단을 확인할 수 있습니다."}
          </p>
          <div className="home-actions">
            <button
              className="primary"
              onClick={() => (closed ? schedule() : go(current.page))}
            >
              {current.button}
              <ArrowRight />
            </button>
            {closed && (
              <button className="outline" onClick={() => go(0)}>
                신청 내역 보기
              </button>
            )}
          </div>
        </div>
        <div className="home-month" aria-hidden="true">
          <CalendarDays />
          <b>{Number(plan.month.slice(5))}월</b>
        </div>
      </div>
      {intake && (
        <p className="missing-list">
          <b>미신청 {missing.length}명</b>{" "}
          {missing.map((p) => p.name).join(", ") || "모두 제출했습니다."}
        </p>
      )}
      <div className="home-links">
        {!!waiting && (
          <button onClick={() => go(6)}>
            <ArrowLeftRight />
            처리할 교환 요청 {waiting}건
            <ArrowRight />
          </button>
        )}
        <button onClick={() => go(2)}>
          <Users />
          참여 직원 {plan.staff.length}명<ArrowRight />
        </button>
        <button onClick={() => go(3)}>
          <CalendarDays />
          {plan.phase === "setup"
            ? "신청 기간 설정"
            : shortDate(plan.start) + " ~ " + shortDate(plan.end)}
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}
