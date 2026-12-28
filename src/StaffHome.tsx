import { ArrowRight, CalendarDays } from "lucide-react";
import { dow, empty, shortDate, workflow, type Plan } from "./domain";
import { quotaText } from "./StaffRow";
import { StaffSwaps } from "./Changes";

const weekdays = " 월화수목금토일";
type Props = { plan: Plan; me: string; today: string; go: (i: number) => void };

function mine({ plan, me }: Pick<Props, "plan" | "me">) {
  const month = Number(plan.month.slice(5));
  return {
    month,
    person: plan.staff.find((p) => p.id === me)!,
    sent: !!plan.requests[me],
    request: plan.requests[me] ?? empty(),
    off: plan.phase === "published" ? (plan.off[me] ?? []) : null,
    label: (d: number) => `${month}/${d}(${weekdays[dow(plan.month, d)]})`,
  };
}

export function Results({ plan, me }: Pick<Props, "plan" | "me">) {
  const { request, off, label } = mine({ plan, me });
  if (!request.dates.length) return <p>날짜를 지정한 신청이 없습니다.</p>;
  return (
    <ul className="my-results">
      {request.dates.map((d) => (
        <li key={d}>
          <b>{label(d)}</b>
          <span className={off ? (off.includes(d) ? "applied" : "missed") : ""}>
            {off ? (off.includes(d) ? "반영" : "미반영") : "제출"}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function StaffHome({ plan, me, today, go }: Props) {
  const { month, person, sent, request, off, label } = mine({ plan, me });
  const { key } = workflow(plan, today);
  const applied = request.dates.filter((d) => off?.includes(d)).length;
  const view =
    key === "ready"
      ? {
          title: `${month}월 휴무 신청은 ${shortDate(plan.start)}에 시작해요`,
          text: `신청 마감은 ${shortDate(plan.end)}이에요.`,
        }
      : key === "open"
        ? {
            title: sent
              ? "신청했어요. 마감 전까지 고칠 수 있어요"
              : `${month}월 휴무를 신청해 주세요`,
            text: `${shortDate(plan.end)}까지 신청할 수 있습니다.`,
            button: sent ? "신청 내용 고치기" : "휴무 신청하기",
            page: 1,
          }
        : off
          ? {
              title: `${month}월 근무표가 확정됐어요`,
              text: `내 휴무 ${off.length}일, 날짜 신청 ${request.dates.length}건 중 ${applied}건 반영`,
              button: "전체 근무표 보기",
              page: 0,
            }
          : {
              title: `관리자가 ${month}월 근무표를 만들고 있어요`,
              text: sent
                ? "신청이 마감됐습니다. 확정되면 이곳에서 결과를 볼 수 있어요."
                : "휴무 신청을 하지 않았습니다. 필요하면 관리자에게 문의하세요.",
              button: "신청 현황 보기",
              page: 0,
            };
  return (
    <section className="card admin-home staff-home">
      <div className="home-lead">
        <div>
          <strong>
            {person.name}님, {quotaText(person)}
          </strong>
          <h2>{view.title}</h2>
          <p>{view.text}</p>
          {view.button && (
            <button className="primary" onClick={() => go(view.page)}>
              {view.button}
              <ArrowRight />
            </button>
          )}
        </div>
        <div className="home-month" aria-hidden="true">
          <CalendarDays />
          <b>{month}월</b>
        </div>
      </div>
      {off && (
        <div className="missing-list">
          <b>내 휴무일</b> {off.map(label).join(", ") || "없음"}
        </div>
      )}
      {sent && (
        <div className="missing-list">
          <b>내 신청</b>
          <Results plan={plan} me={me} />
        </div>
      )}
    </section>
  );
}

export function MyRequests({
  plan,
  me,
  today,
  go,
  swap,
}: Props & { swap: Parameters<typeof StaffSwaps>[0]["submit"] }) {
  const { sent, request } = mine({ plan, me });
  const open = workflow(plan, today).key === "open";
  return (
    <>
      <section className="card panel">
        <h2>휴무 신청</h2>
        {sent ? (
          <>
            <p>
              선호 요일{" "}
              {request.pref.map((d) => weekdays[d]).join(", ") || "없음"}
            </p>
            <Results plan={plan} me={me} />
          </>
        ) : (
          <p>아직 제출한 신청이 없습니다.</p>
        )}
        {open && (
          <button className="primary" onClick={() => go(1)}>
            {sent ? "신청 내용 고치기" : "휴무 신청하기"}
          </button>
        )}
      </section>
      <StaffSwaps plan={plan} me={me} today={today} submit={swap} />
    </>
  );
}
