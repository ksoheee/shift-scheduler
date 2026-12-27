import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sample } from "../src/domain.ts";
const b = await chromium.launch({ channel: "chrome", chromiumSandbox: true });
try {
  const x = sample();
  x.phase = "open";
  x.start = "2020-01-01";
  x.end = "2099-01-01";
  delete x.requests.G;
  delete x.requests.H;
  for (const r of Object.values(x.requests)) r.notes = {};
  for (const width of [1360, 1160, 950, 761, 760, 390, 320]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(4500);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const step = (name) =>
      p.locator(".month-steps button").filter({ hasText: name });
    const fits = async () =>
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "overflow " + width,
      );
    await p.addInitScript(
      (plan) =>
        localStorage.setItem("haru.v1." + plan.month, JSON.stringify(plan)),
      x,
    );
    await p.goto(process.env.URL);
    await p.getByLabel("체험 계정").waitFor();
    await p.evaluate(() => document.fonts.ready);
    const capture = async (name) => {
      if (process.env.SHOTS && (width === 1360 || width === 390))
        await p.screenshot({
          path: process.env.SHOTS + "/" + name + "-" + width + ".png",
        });
    };
    if (process.env.BASELINE) {
      await capture("before");
      await p.close();
      continue;
    }
    await p.getByText("미신청 2명").waitFor();
    await fits();
    const box = await p.locator(".nav").boundingBox();
    assert(box.y < 100);
    await capture("home");
    assert.deepEqual(await p.locator(".nav button").allTextContents(), [
      "홈",
      "근무표",
      "변경 요청",
      "지난 근무표",
      "직원 관리",
    ]);
    await click("신청 현황 보기");
    await p.locator(".board").waitFor();
    assert.equal(await step("휴무 신청").getAttribute("aria-current"), "step");
    assert(await step("편성·확정").isDisabled());
    await fits();
    await capture("requests");
    await step("근무 조건").click();
    assert(await p.getByLabel("신청 시작일").isEnabled());
    await click("근무표");
    await p.getByText("6 / 8명 제출").waitFor();
    await click("홈");
    await click("다음 달");
    await click("근무 조건 설정");
    await p.getByText(/기본 조건 통과/).waitFor();
    await fits();
    await capture("conditions");
    await click("성수기");
    await p.getByLabel("최소 근무 인원", { exact: true }).fill("7");
    await click("하루 최소 5명으로 조정");
    await click("비수기");
    await click("9일 5명");
    await click("이날 최소 근무 인원 증가");
    await capture("dialog");
    await click("완료");
    await click("9일 6명");
    await p.getByLabel("전원 출근일").check();
    await click("완료");
    await click("9일 전원 출근");
    await p.getByLabel("전원 출근일").uncheck();
    await click("완료");
    assert.equal(
      await p.locator(".day-grid button[aria-label$='일 5명']").count(),
      31,
    );
    const min = p.getByLabel("최소 근무 인원", { exact: true });
    await min.fill("9");
    assert.equal(
      await p.locator(".day-grid button[aria-label$='일 9명']").count(),
      31,
    );
    await p.getByText(/편성 불가 · 아래/).waitFor();
    await min.fill("5");
    if (width === 1360) {
      await click("사전 검증");
      await p.getByText(/편성 가능 · 모든/).waitFor({ timeout: 32000 });
      await min.fill("4");
      await p.getByText(/기본 조건 통과/).waitFor();
    }
    await click("이전 달");
    await p.getByLabel("체험 계정").selectOption("C");
    await p.getByText("신청했어요. 마감 전까지 고칠 수 있어요").waitFor();
    assert.deepEqual(await p.locator(".nav button").allTextContents(), [
      "홈",
      "캘린더",
      "내 요청",
    ]);
    await fits();
    await capture("staff-home");
    await click("캘린더");
    await p.getByText("직원별 신청", { exact: false }).waitFor();
    await click("내 요청");
    await p.getByText("근무 교환", { exact: true }).waitFor();
    await fits();
    await click("홈");
    assert((await p.locator(".nav").boundingBox()).y < 100);
    await click("신청 내용 고치기");
    assert(await p.locator(".cell.forced").first().isDisabled());
    assert.equal(
      await p.locator(".panel .item span").filter({ hasText: " / " }).count(),
      1,
    );
    assert.equal(
      await p.locator(".admin-home, .conditions, .month-steps").count(),
      0,
    );
    await fits();
    await p.close();
    console.log(width, "OK");
  }
  if (!process.env.BASELINE) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(4000);
    await p.goto(process.env.URL + "?tour=setup");
    await p.getByText("날짜별 설정").waitFor();
    await p.getByRole("button", { name: "지난 근무표", exact: true }).click();
    await p.getByText(/확정 근무표 · 8명/).waitFor();
    await p.getByRole("button", { name: "변경 요청", exact: true }).click();
    await p.getByText(/체험용 예시/).waitFor();
    for (const [phase, title] of [
      ["open", "신청 마감"],
      ["draft", "다시 편성"],
      ["published", "공개 완료"],
    ]) {
      await p.getByLabel("체험할 단계").selectOption(phase);
      await p.getByText(title, { exact: true }).waitFor();
    }
    await p.close();
    console.log("tour OK");
  }
} finally {
  await b.close();
}
