import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome", chromiumSandbox: true });
const p = await b.newPage({ viewport: { width: 1360, height: 940 } });
p.setDefaultTimeout(10000);
p.on("pageerror", (e) => console.log("browser error", e.message));
p.on("dialog", (d) => d.accept());
const click = (name) => p.getByRole("button", { name, exact: true }).click();
const role = (id) => p.getByLabel("체험 계정").selectOption(id);
try {
  await p.goto(process.env.URL || "http://127.0.0.1:5191/");
  await click("초안 확인");
  await p.getByText("편성 요약").waitFor();
  await p.evaluate(() => document.fonts.ready);
  if (process.env.W)
    await p.screenshot({ path: process.env.W + "/desktop.png" });
  await click("다시 편성");
  await p.waitForTimeout(450);
  await p.waitForFunction(
    () => localStorage.getItem("haru.v1.2026-12") !== null,
  );
  await click("확정 및 공개");
  await p.getByText("공개 완료").waitFor();
  await role("C");
  await p.getByText("12월 근무표가 확정됐어요").waitFor();
  await click("내 요청");
  await p.getByText("반영", { exact: true }).first().waitFor();
  await click("홈");
  await click("전체 근무표 보기");
  await p.getByText("직원별 휴무", { exact: false }).waitFor();
  assert.equal(await p.getByText("편성 요약").count(), 0);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(250);
  if (process.env.W)
    await p.screenshot({ path: process.env.W + "/mobile.png" });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await role("admin");
  await click("다음 달");
  await click("근무 조건 설정");
  await p.locator("input[type=date]").first().fill("2020-01-01");
  await p.locator("input[type=date]").last().fill("2035-01-01");
  await click("근무 조건 설정 완료");
  await p.getByText("신청 접수").waitFor();
  await click("수정하기");
  await click("수정 취소");
  await role("C");
  await click("휴무 신청하기");
  await click("금");
  await click("다음");
  await click("3일 0명 신청");
  await p.locator("input[placeholder*=사유]").fill("개인 일정");
  await click("다음");
  await p.getByText("개인 일정").waitFor();
  await click("제출하기");
  await p.waitForFunction(() =>
    localStorage.getItem("haru.v1.2027-01")?.includes("개인 일정"),
  );
  await p.getByText("신청했어요. 마감 전까지 고칠 수 있어요").waitFor();
  await role("admin");
  await click("휴무 신청");
  await click("다음");
  await click("4일 0명 신청");
  await click("다음");
  await click("제출하기");
  await p.getByText("1월 휴무를 신청했어요").waitFor();
  await click("근무표");
  await p.getByText("2 / 8명 제출").waitFor();
  await click("신청 마감");
  await p.getByRole("button", { name: "자동 편성", exact: true }).waitFor();
  await role("C");
  await p.getByText("관리자가 1월 근무표를 만들고 있어요").waitFor();
  await role("admin");
  await click("홈");
  await click("자동 편성 실행");
  await p.getByText("편성 요약").waitFor();
  await click("확정 및 공개");
  await p.getByText("공개 완료").waitFor();
  console.log("Chrome flow passed");
} catch (e) {
  console.log((await p.locator("body").innerText()).slice(0, 400));
  throw e;
} finally {
  await b.close();
}
