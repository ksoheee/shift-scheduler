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
  await click("근무표");
  await role("C");
  await click("휴무 신청");
  await click("3일");
  await p.locator("input[placeholder*=사유]").fill("개인 일정");
  await click("신청 저장");
  await p.waitForFunction(() =>
    localStorage.getItem("haru.v1.2027-01")?.includes("개인 일정"),
  );
  await role("admin");
  await click("근무표");
  await click("신청 마감");
  await click("자동 편성");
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
