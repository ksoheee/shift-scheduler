import { chromium } from "playwright-core";
import { join } from "node:path";
import assert from "node:assert/strict";
// Run with a demo build with both VITE_SUPABASE_* variables empty.
const root = process.env.DEMO_BUILD;
assert(root);
const browser = await chromium.launch({
  channel: "chrome",
  chromiumSandbox: true,
});
// [상황, 홈 문구, 근무표 첫 화면 문구]
const cases = [
  ["setup", "이번 달 근무 조건을 정해 주세요", "아직 휴무 신청을 받지 않아요"],
  ["ready", /^휴무 신청은 .+에 시작해요$/, "휴무 신청 시작 전입니다"],
  ["open", "휴무 신청을 받고 있어요", "6 / 8명 제출"],
  ["crowded", "휴무 신청을 받고 있어요", "신청이 몰린 날짜 3일"],
  [
    "closed",
    "신청을 바탕으로 근무표를 편성하세요",
    "신청 마감, 직원이 낸 원본",
  ],
  ["draft", "공개 전 근무표를 검토하세요", "편성 요약"],
  ["published", "직원에게 근무표를 공개했어요", "편성 요약"],
  ["infeasible", "이번 달 근무 조건을 정해 주세요", null],
  ["unknown", "이번 달 근무 조건을 정해 주세요", null],
];
async function check(width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => {
    throw e;
  });
  let accept = true;
  p.on("dialog", (d) => (accept ? d.accept() : d.dismiss()));
  await p.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== "http://localhost:5298") return route.abort();
    return route.fulfill({
      path: join(root, u.pathname === "/" ? "index.html" : u.pathname),
    });
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const see = (text) => p.getByText(text, { exact: true }).first().waitFor();
  const settled = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `overflow ${width} ${name}`,
    );
    if (process.env.SHOTS && [1360, 390].includes(width))
      await p.screenshot({
        path: `${process.env.SHOTS}/s-${name}-${width}.png`,
      });
  };
  await p.goto("http://localhost:5298/");
  for (const [scenario, home, roster] of cases) {
    await p.getByLabel("체험할 상황").selectOption(scenario);
    await see(home);
    assert(!/[·ㆍ・•]/.test(await p.locator("body").innerText()));
    if (scenario === "closed") {
      const [a, b] = await p
        .locator(".home-actions button")
        .evaluateAll((all) =>
          all.map((e) => {
            const { width, height } = e.getBoundingClientRect();
            return width + "x" + height;
          }),
        );
      assert.equal(a, b);
    }
    assert.equal(await p.getByLabel("이전 달").count(), 0);
    await settled("home-" + scenario);
    await click("근무표");
    if (roster) await see(roster);
    await settled("roster-" + scenario);
    if (scenario === "crowded") {
      await click("도현우 신청 상세보기");
      assert.equal(await p.locator("dialog[open] li").count(), 4);
      await p.locator("dialog[open]").getByText("이사").waitFor();
      await settled("detail");
      await p.keyboard.press("Escape");
    }
    await click("직원 관리");
    if (scenario === "setup") {
      await see("월 휴무 4회");
      await settled("staff");
      await click("강민서 수정");
      await p.locator("dialog[open]").getByLabel("월 휴무 횟수").fill("5");
      await p.waitForFunction(
        () =>
          getComputedStyle(document.querySelector("dialog[open] .primary"))
            .backgroundColor === "rgb(40, 93, 224)",
      );
      await settled("staff-edit");
      await click("저장");
      await see("월 휴무 5회");
      await click("한소율 삭제");
      await see("이 달 참여 직원 7명");
      await click("한소율 참여");
    } else if (!["infeasible", "unknown"].includes(scenario))
      assert.equal(await p.getByText("수정", { exact: true }).count(), 0);
    await click("운영 설정");
    const setup = ["setup", "infeasible", "unknown"].includes(scenario);
    assert.equal(await p.getByLabel("신청 시작일").count(), setup ? 1 : 0);
    if (scenario === "infeasible") {
      await see("편성 불가. 아래 조건을 조정하세요.");
      await see("하루 최소 5명으로 조정");
      assert(
        await p
          .getByRole("button", { name: "근무 조건 설정 완료" })
          .isDisabled(),
      );
    }
    if (scenario === "unknown") {
      await click("근무 조건 설정 완료");
      await p.getByText(/^판단 미완료/).waitFor();
    }
    await settled("settings-" + scenario);
    await click("휴무 신청");
    if (scenario === "open") await see("선호 휴무 요일");
    if (scenario === "ready") await see("휴무 신청 시작 전이에요");
    if (scenario === "crowded") {
      // 제출하지 않은 변경은 제출한 신청으로 보이지 않는다.
      await see("1월 휴무를 신청했어요");
      await click("신청 내용 고치기");
      await click("다음");
      await click("7일 0명 신청");
      await click("근무표");
      await click("휴무 신청");
      await see("고치던 내용이 있어요. 아직 제출하지 않았습니다.");
      assert.equal(await p.getByText(/^1\/7/).count(), 0);
      await p.getByText(/^1\/16/).waitFor();
    }
    await settled("request-" + scenario);
  }
  // 확정 근무표: 표, 주 단위, 신청 원본, 지난 달
  await p.getByLabel("체험할 상황").selectOption("published");
  await see("직원에게 근무표를 공개했어요");
  await click("근무표");
  await click("표");
  await click("월 전체");
  assert.equal(await p.locator(".roster-table thead th").count(), 33);
  assert.equal(await p.locator(".roster-table .violation").count(), 0);
  assert.equal(await p.locator(".roster-table .unmet").count(), 2);
  assert.equal(await p.locator(".roster-table .hot").count(), 0);
  await settled("table");
  await click("주 단위");
  assert.equal(await p.locator(".roster-table thead th").count(), 8);
  await click("다음 주");
  assert.equal(await p.locator(".roster-table thead th").count(), 9);
  await settled("table-week");
  await click("신청 현황");
  await see("신청 마감, 직원이 낸 원본");
  // 지난 달은 월 이동으로 본다.
  assert.equal(await p.getByText("지난 근무표").count(), 0);
  await click("이전 달");
  await p.locator(".cal").waitFor();
  await see("필수 근무 조건 충족");
  await settled("past");
  await click("표");
  await click("월 전체");
  assert.equal(await p.locator(".roster-table .violation").count(), 0);
  // 직원에게는 본인의 미반영 신청만 보이고 최소 인원은 보이지 않는다.
  await click("다음 달");
  await p.getByLabel("체험 계정").selectOption("D");
  await click("캘린더");
  await click("표");
  await click("월 전체");
  assert.equal(await p.locator(".roster-table tr:has(.unmet)").count(), 1);
  assert.equal(await p.getByText("근무/최소").count(), 0);
  assert.equal(await p.locator(".roster-table .violation").count(), 0);
  assert.equal(await p.locator(".roster-table tfoot tr").count(), 1);
  await settled("staff-table");
  // 다음 달 일정이 없으면 직원 홈은 이번 달을 보여 준다.
  await p.getByLabel("체험할 상황").selectOption("setup");
  await see("이번 달 근무 조건을 정해 주세요");
  await p.getByLabel("체험 계정").selectOption("D");
  await see("12월 근무표가 확정됐어요");
  // 초안을 표에서 고치면 저장 전까지 공개할 수 없다.
  await p.getByLabel("체험할 상황").selectOption("draft");
  await see("공개 전 근무표를 검토하세요");
  await click("근무표");
  await click("표");
  await click("월 전체");
  // 확정 전에는 몰린 날짜가 표와 목록, 날짜 창에 보인다.
  assert.equal(await p.locator(".roster-table thead .hot").count(), 2);
  await settled("draft-table");
  await p.locator(".panel .item", { hasText: "19일 (토)" }).first().click();
  await p
    .locator("dialog[open]")
    .getByText(/4명 신청, 휴무 가능 3명/)
    .waitFor();
  await settled("draft-day");
  await p.locator("dialog[open] .item button.active").first().click();
  await p.keyboard.press("Escape");
  await see("초안 저장");
  assert.equal(await p.getByText("확정 및 공개").count(), 0);
  // 저장하지 않은 초안은 확인 없이 버리지 않는다.
  accept = false;
  await click("이전 달");
  await see("초안 저장");
  await p.getByText("2026년 12월", { exact: true }).waitFor();
  accept = true;
  await click("이전 달");
  await p.getByText("2026년 11월", { exact: true }).waitFor();
  await click("처음부터");
  await see("공개 전 근무표를 검토하세요");
  // 직원 캘린더에도 몰린 날짜가 보이고 최소 인원은 보이지 않는다.
  await p.getByLabel("체험할 상황").selectOption("crowded");
  await see("휴무 신청을 받고 있어요");
  await p.getByLabel("체험 계정").selectOption("H");
  await click("캘린더");
  await p.locator(".cell.hot").first().waitFor();
  assert.equal(await p.locator(".cell.hot").count(), 3);
  await settled("staff-crowded");
  await p.locator(".cell.hot").first().click();
  await p
    .locator("dialog[open]")
    .getByText(/몰린 날짜예요/)
    .waitFor();
  assert.equal(await p.getByText(/휴무 가능/).count(), 0);
  await p.keyboard.press("Escape");
  // 다른 달을 보다가 홈으로 오면 이번에 편성할 달로 돌아온다.
  await click("이전 달");
  await click("홈");
  await p.getByText("2027년 1월", { exact: true }).waitFor();
  await p.getByLabel("체험 계정").selectOption("admin");
  if (width === 1360) {
    // 몰린 신청도 편성할 수 있고, 반영하지 못한 신청을 따로 보여 준다.
    await p.getByLabel("체험할 상황").selectOption("crowded");
    await see("휴무 신청을 받고 있어요");
    await click("근무표");
    await click("신청 마감");
    await click("자동 편성");
    await p.getByText("필수 근무 조건 충족").waitFor({ timeout: 40000 });
    assert(+(await p.locator(".panel em").last().innerText()) > 0);
  }
  await context.close();
  console.log(width, "OK");
}
try {
  await Promise.all([1360, 950, 760].map(check));
  await Promise.all([1160, 390, 320].map(check));
} finally {
  await browser.close();
}
