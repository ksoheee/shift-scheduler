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
    await capture("home");
    await click("신청 현황 보기");
    await p.locator(".board").waitFor();
    await click("근무 조건");
    assert(await p.getByLabel("신청 시작일").isDisabled());
    await click("홈");
    await click("다음 달");
    await click("근무 조건 설정");
    await p.getByText(/기본 조건 통과/).waitFor();
    await fits();
    await capture("conditions");
    const min = p.getByLabel("최소 근무 인원", { exact: true });
    await min.fill("9");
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
    await p.getByText("휴무 신청 확인", { exact: true }).waitFor();
    assert.equal(
      await p.locator(".admin-home, .conditions, .flow-steps").count(),
      0,
    );
    await fits();
    await p.close();
    console.log(width, "OK");
  }
} finally {
  await b.close();
}
