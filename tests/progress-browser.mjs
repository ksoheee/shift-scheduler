import { chromium } from "playwright-core";
import { sample } from "../src/domain.ts";
import { join } from "node:path";
import assert from "node:assert/strict";
// Run with a demo build with both VITE_SUPABASE_* variables empty.
const root = process.env.DEMO_BUILD;
assert(root);
const plan = sample();
plan.phase = "open";
plan.start = "2000-01-01";
plan.end = "2099-01-05";
delete plan.requests.F;
delete plan.requests.G;
delete plan.requests.H;
for (const r of Object.values(plan.requests)) r.notes = {};
const browser = await chromium.launch({
  channel: "chrome",
  chromiumSandbox: true,
});
try {
  for (const width of [1360, 1160, 950, 760, 390, 320]) {
    const p = await browser.newPage({ viewport: { width, height: 940 } });
    p.setDefaultTimeout(3000);
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== "http://localhost:5298") return route.abort();
      return route.fulfill({
        path: join(root, u.pathname === "/" ? "index.html" : u.pathname),
      });
    });
    await p.addInitScript(
      (x) => localStorage.setItem("haru.v1." + x.month, JSON.stringify(x)),
      plan,
    );
    await p.goto("http://localhost:5298/");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    if (await p.getByText("신청 현황 보기", { exact: true }).count())
      await click("신청 현황 보기");
    await p.getByText("직원별 신청", { exact: true }).waitFor();
    await p.evaluate(() => document.fonts.ready);
    const fits = async () =>
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await fits();
    if (process.env.SHOTS && [1360, 390].includes(width))
      await p.screenshot({
        path: process.env.SHOTS + "/intake-" + width + ".png",
        fullPage: true,
      });
    await p.getByText("5 / 8명 제출").waitFor();
    await p.getByText("미신청 3명").waitFor();
    assert.equal(await p.locator(".overbook-row").count(), 1);
    await p.locator(".overbook-row").click();
    assert.equal(await p.locator("dialog[open] .applicant").count(), 4);
    await p.keyboard.press("Escape");
    await click("12월 3일 신청 0명");
    await p.getByText("이날은 신청이 없습니다.").waitFor();
    await p.keyboard.press("Escape");
    await click("미신청자 알림");
    await p.locator("dialog[open]").waitFor();
    await p.keyboard.press("Escape");
    p.on("dialog", (d) => d.accept());
    await click("신청 마감");
    await p.getByText("특정 날짜 신청").waitFor();
    await click("신청 내역 보기");
    await click("자동 편성으로");
    await p.getByText("특정 날짜 신청").waitFor();
    await p.getByLabel("체험 계정").selectOption("C");
    await p.getByText("휴무 신청 확인", { exact: true }).waitFor();
    assert.equal(await p.locator(".request-progress").count(), 0);
    await fits();
    console.log(width, "admin + staff OK");
    await p.close();
  }
} finally {
  await browser.close();
}
