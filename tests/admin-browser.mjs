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
    p.on("dialog", (d) => d.accept());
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
    const box = await p.locator(".nav").boundingBox();
    assert(box.y < 100);
    await capture("home");
    assert.deepEqual(await p.locator(".nav button").allTextContents(), [
      "홈",
      "근무표",
      "변경 요청",
      "직원 관리",
      "운영 설정",
      "휴무 신청",
    ]);
    await click("신청 현황 보기");
    await p.locator(".board").waitFor();
    await fits();
    await capture("requests");
    await click("운영 설정");
    await p.getByText("하루 5명").waitFor();
    await fits();
    await click("수정하기");
    assert(await p.getByLabel("신청 시작일").isEnabled());
    await click("홈");
    await click("운영 설정");
    await click("다음 달");
    await p.getByText("인원 조건을 충족해요").waitFor();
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
    await p.getByText(/편성 불가\. 아래/).waitFor();
    await min.fill("5");
    if (width === 1360) {
      await click("사전 검증");
      await p.getByText(/편성 가능\. 모든/).waitFor({ timeout: 32000 });
      await min.fill("4");
      await p.getByText("인원 조건을 충족해요").waitFor();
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
    await p.getByText("휴무 교환", { exact: true }).waitFor();
    await fits();
    await click("홈");
    assert((await p.locator(".nav").boundingBox()).y < 100);
    await click("신청 내용 고치기");
    await p.getByText("선호 휴무 요일").waitFor();
    await fits();
    await capture("staff-request");
    await click("다음");
    assert(await p.locator(".day-grid .must").first().isDisabled());
    assert.equal(
      await p
        .getByRole("button", { name: "25일 3명 신청", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(await p.locator(".admin-home, .conditions").count(), 0);
    await fits();
    await p.close();
    console.log(width, "OK");
  }
} finally {
  await b.close();
}
