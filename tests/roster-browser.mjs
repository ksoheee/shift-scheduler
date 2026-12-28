import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Serve only a fixture build in memory. No requests reach a live backend.
const root = process.env.ROSTER_BUILD;
assert(root);
const browser = await chromium.launch({
  channel: "chrome",
  chromiumSandbox: true,
});
try {
  for (const width of [1360, 390, 320]) {
    for (const admin of [true, false]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      page.setDefaultTimeout(3500);
      page.on("dialog", (d) => d.accept());
      const user = { id: "admin", email: "demo@example.org" };
      const team = [
        { id: "admin", role: "manager", name: "가상 관리자", quota: 4 },
      ];
      let items = [];
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin === "http://localhost:5298") {
          const path =
            url.pathname === "/" ? "index.html" : url.pathname.slice(1);
          return route.fulfill({ path: join(root, path) });
        }
        if (url.origin !== "https://haru.invalid") return route.abort();
        const method = url.pathname.split("/").pop();
        const entry = {
          id: "fixture",
          name: "가상 직원",
          quota: 8,
          role: "staff",
          status: "접속 대기",
        };
        if (method === "issue_staff_link") items = [entry];
        if (method === "disable_staff") items = [{ ...entry, status: "차단" }];
        const data = {
          token: {
            access_token: "fixture",
            refresh_token: "fixture",
            expires_in: 3600,
            user,
            token_type: "bearer",
          },
          user,
          claim_membership: true,
          calendar_read: { admin: true, me: user.id, team, plan: null },
          staff_status: items,
          issue_staff_link: { id: entry.id, token: "fixture" },
          disable_staff: null,
          staff_calendar_read: {
            admin: false,
            me: "fixture",
            team: [],
            plan: null,
          },
        };
        return route.fulfill({ json: data[method] ?? null });
      });
      if (!admin)
        await page.addInitScript(() =>
          localStorage.setItem("haru.staff.https://haru.invalid", "fixture"),
        );
      await page.goto("http://localhost:5298/");
      const click = (name) =>
        page.getByRole("button", { name, exact: true }).click();
      if (admin) {
        await page.locator("input[name=email]").fill(user.email);
        await page.locator("input[name=password]").fill("fixture-only");
        await click("관리자 로그인");
        await click("직원 관리");
        const rows = page.locator(".staffrow");
        await page
          .getByRole("button", { name: / 수정$/ })
          .first()
          .click();
        await rows.first().locator("input").fill("6");
        await click("저장");
        await page.getByPlaceholder("이름", { exact: true }).fill("가상 직원");
        await click("등록 및 발급");
        await click("닫기");
        await page.getByText(/접속 대기/).waitFor();
        await page.evaluate(() => document.fonts.ready);
        if (process.env.SHOTS && width === 1360)
          await page.locator(".config").screenshot({ path: process.env.SHOTS });
        if (!process.env.BASELINE) {
          assert.equal(await rows.count(), 2);
          assert.match(await rows.first().innerText(), /월 휴무 6회/);
          await click("차단");
          await page.getByText(/차단 해제 및 발급/).waitFor();
          assert.equal(await rows.count(), 1);
          assert.match(await rows.first().innerText(), /월 휴무 6회/);
        }
      } else {
        await page.getByText(/등록된 근무 일정이 없습니다/).waitFor();
        assert.equal(
          await page.getByText("직원 관리", { exact: true }).count(),
          0,
        );
      }
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      console.log(width, admin ? "admin" : "staff", "OK");
      await page.close();
    }
  }
} finally {
  await browser.close();
}
