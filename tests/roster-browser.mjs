import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sample } from "../src/domain.ts";
import { example } from "../src/example.ts";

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
      let items = [],
        unpublished = false;
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin === "http://localhost:5298") {
          const path =
            url.pathname === "/" ? "index.html" : url.pathname.slice(1);
          return route.fulfill({ path: join(root, path) });
        }
        if (url.origin !== "https://haru.invalid") return route.abort();
        const method = url.pathname.split("/").pop();
        // 004와 005를 적용한 DB의 직원 응답: 이번 달만 확정돼 있다.
        const asked = route.request().postDataJSON()?.m;
        const now = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" })
          .format(new Date())
          .slice(0, 7);
        const { min, overrides, ...plan } = {
          ...sample(),
          ...structuredClone(example),
          month: now,
          phase: "published",
        };
        plan.staff = plan.staff.map((e) =>
          e.id === "C" ? e : { id: e.id, name: e.name },
        );
        const entry = {
          id: "fixture",
          name: "가상 직원",
          quota: 8,
          role: "staff",
          status: "접속 대기",
        };
        if (method === "add_staff") items = [{ ...entry, status: "미연결" }];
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
          calendar_read: {
            admin: true,
            me: user.id,
            team,
            plan:
              unpublished && asked === now
                ? { ...sample(), month: now, phase: "closed", off: {} }
                : null,
          },
          logout: {},
          staff_status: items,
          add_staff: entry.id,
          issue_staff_link: { id: entry.id, token: "fixture" },
          disable_staff: null,
          staff_calendar_read: {
            admin: false,
            me: "C",
            team: [],
            plan: asked === now ? plan : null,
          },
        };
        return route.fulfill({ json: data[method] ?? null });
      });
      if (!admin)
        await page.addInitScript(() =>
          localStorage.setItem("haru.staff.https://haru.invalid", "fixture"),
        );
      for (const path of admin ? ["#staff=x", ""] : [""]) {
        await page.goto("http://localhost:5298/" + path);
        if (!admin) continue;
        await page.locator(".login").waitFor();
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `login ${path} ${width}`,
        );
      }
      const click = (name) =>
        page.getByRole("button", { name, exact: true }).click();
      if (admin) {
        const login = async () => {
          await page.locator("input[name=email]").fill(user.email);
          await page.locator("input[name=password]").fill("fixture-only");
          await click("관리자 로그인");
        };
        await login();
        await click("직원 관리");
        const rows = page.locator(".staffrow");
        await page
          .getByRole("button", { name: / 수정$/ })
          .first()
          .click();
        await rows.first().locator("input").fill("6");
        await click("저장");
        await click("직원 등록");
        await page.getByPlaceholder("이름", { exact: true }).fill("가상 직원");
        await click("등록하기");
        // 창에 완료가 보이고, 다음 직원을 이어서 입력할 수 있다.
        await page.getByText("가상 직원님을 등록했습니다.").waitFor();
        await click("한 명 더 등록");
        await page.waitForFunction(
          () => document.activeElement?.getAttribute("name") === "name",
        );
        await click("취소");
        assert.equal(await page.locator("dialog[open]").count(), 0);
        assert.equal(await rows.count(), 2);
        await click("링크와 QR");
        await click("가상 직원 링크와 QR 발급");
        const issued = page.locator("dialog[open]");
        await issued.getByAltText("직원 전용 연결 QR 코드").waitFor();
        assert.match(
          await issued.getByLabel("직원 전용 링크").inputValue(),
          /#staff=fixture$/,
        );
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `link ${width}`,
        );
        if (process.env.LINK_SHOT && width === 390)
          await page.screenshot({ path: process.env.LINK_SHOT });
        await click("닫기");
        await page.getByText(/접속 대기/).waitFor();
        await click("직원 명단");
        await page.evaluate(() => document.fonts.ready);
        if (process.env.SHOTS && width === 1360)
          await page.locator(".config").screenshot({ path: process.env.SHOTS });
        if (!process.env.BASELINE) {
          assert.equal(await rows.count(), 2);
          assert.match(await rows.first().innerText(), /월 휴무 6회/);
          await click("링크와 QR");
          await click("가상 직원 차단");
          await page.getByText(/차단 해제 및 발급/).waitFor();
          await page.evaluate(() => history.back());
          await page.getByText("이 달 참여 직원").waitFor();
          assert.equal(await rows.count(), 1);
          assert.match(await rows.first().innerText(), /월 휴무 6회/);
          // 다시 로그인하면 보던 달이 아니라 홈의 달에서 시작한다.
          const month = page.locator(".month b");
          await click("홈");
          await page.getByText("지금 할 일").waitFor();
          const start = await month.innerText();
          await click("근무표");
          await click("이전 달");
          await click("이전 달");
          assert.notEqual(await month.innerText(), start);
          await page.getByTitle("로그아웃").click();
          await login();
          await page.getByText("지금 할 일").waitFor();
          assert.equal(await month.innerText(), start);
          // 이번 달을 아직 공개하지 않았으면 홈은 이번 달을 보여 준다.
          unpublished = true;
          await page.getByTitle("새로고침").click();
          await page.getByText("신청 내역 보기").waitFor();
          assert.notEqual(await month.innerText(), start);
        }
      } else {
        await page.getByText(/근무표가 확정됐어요/).waitFor();
        await click("캘린더");
        await page.locator(".cal").waitFor();
        await click("표");
        await click("월 전체");
        assert.equal(await page.locator(".roster-table .violation").count(), 0);
        await click("다음 달");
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
