import { chromium } from "playwright-core";
import { sample } from "../src/domain.ts";
import { join } from "node:path";
import assert from "node:assert/strict";
// Run with a demo build with both VITE_SUPABASE_* variables empty.
const root = process.env.DEMO_BUILD;
assert(root);
const plan = sample();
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
    await p.getByText("직원별 신청", { exact: false }).waitFor();
    await p.evaluate(() => document.fonts.ready);
    if (width === 1360 && process.env.SHOT)
      await p.locator("aside").screenshot({ path: process.env.SHOT });
    const fits = async () =>
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await fits();
    if (!process.env.BASELINE) {
      await p.getByText("제출 7 / 8명").waitFor();
      await p.getByText("미신청 · 한소율").waitFor();
      await p
        .locator("button.request-counts")
        .filter({ hasText: "25일" })
        .click();
      await p.locator("dialog[open]").waitFor();
      await p.keyboard.press("Escape");
    }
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
