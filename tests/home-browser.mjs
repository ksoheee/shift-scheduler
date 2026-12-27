import { chromium } from "playwright-core";
import { sample } from "../src/domain.ts";
import { join } from "node:path";
import assert from "node:assert/strict";
// Run with a demo build with both VITE_SUPABASE_* variables empty.
const root = process.env.DEMO_BUILD;
assert(root);
const text = {
  setup: "12월 근무 조건을 정해 주세요",
  open: "직원별 신청",
  closed: "12월 휴무 신청 마감",
  draft: "12월 근무표 초안이 준비됐어요",
  published: "12월 근무표를 공개했어요",
};
const browser = await chromium.launch({
  channel: "chrome",
  chromiumSandbox: true,
});
async function check(width) {
  for (const phase of Object.keys(text)) {
    const plan = { ...sample(), phase, start: "2000-01-01", end: "2099-01-05" };
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(4000);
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
    const settled = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `overflow ${width} ${phase} ${name}`,
      );
      if (process.env.SHOTS && [1360, 390].includes(width))
        await p.screenshot({
          path: `${process.env.SHOTS}/${name}-${phase}-${width}.png`,
        });
    };
    // 홈은 현재 상태에 맞는 화면을 보여 준다.
    await p.getByRole("heading", { name: "홈", exact: true }).waitFor();
    await p.getByText(text[phase], { exact: true }).waitFor();
    assert.deepEqual(await p.locator(".nav button").allTextContents(), [
      "홈",
      "근무표",
      "휴무 신청",
      "직원 관리",
      "운영 설정",
    ]);
    await settled("home");
    // 근무표에는 편성된 근무표만 나온다.
    await p.locator(".nav").getByText("근무표", { exact: true }).click();
    const made = phase === "draft" || phase === "published";
    assert.equal(await p.locator(".cal").count(), made ? 1 : 0);
    assert.equal(
      await p.locator(".request-progress, .intake-summary, main input").count(),
      0,
    );
    if (!made) await p.getByText("아직 편성된 근무표가 없습니다").waitFor();
    await settled("roster");
    // 근무 조건은 운영 설정에만 있고 접수 전까지만 바꿀 수 있다.
    await click("운영 설정");
    assert.equal(
      await p.getByLabel("신청 시작일").isEnabled(),
      phase === "setup",
    );
    await settled("settings");
    // 직원은 기존 두 메뉴를 그대로 쓰고 관리자 홈을 볼 수 없다.
    await p.getByLabel("체험 계정").selectOption("C");
    await p.getByRole("heading", { name: "근무표", exact: true }).waitFor();
    assert.deepEqual(await p.locator(".nav button").allTextContents(), [
      "근무표",
      "휴무 신청",
    ]);
    if (phase !== "published")
      await p
        .getByText(
          phase === "setup"
            ? "이 달에 등록된 근무 일정이 없습니다."
            : "근무표 공개 전입니다",
        )
        .waitFor();
    await settled("staff");
    await p.close();
  }
  console.log(width, "OK");
}
try {
  await Promise.all([1360, 950, 760].map(check));
  await Promise.all([1160, 390, 320].map(check));
} finally {
  await browser.close();
}
