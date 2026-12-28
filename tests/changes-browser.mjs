import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";
import { initial, shift } from "../src/domain.ts";

// 가상 데이터 빌드로 고정 휴무, 인원 부족 공개, 교환, 긴급 수정을 확인한다.
const root = process.env.DEMO_BUILD;
assert(root);
const browser = await chromium.launch({
  channel: "chrome",
  chromiumSandbox: true,
});
const staff = ["가", "나", "다", "라"].map((name, i) => ({
  id: "ABCD"[i],
  name: "가상" + name,
  role: i === 0 || i === 3 ? "manager" : "staff",
  quota: i === 0 || i === 3 ? 4 : 8,
}));
const far = shift(new Date().toISOString().slice(0, 7), 2);
async function start(width, month, delta) {
  const p = await browser.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(15000);
  p.on("dialog", (d) => d.accept());
  await p.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== "http://localhost:5298") return route.abort();
    return route.fulfill({
      path: join(root, u.pathname === "/" ? "index.html" : u.pathname),
    });
  });
  await p.goto("http://localhost:5298/");
  await p.evaluate(
    ([plan, staff]) => {
      localStorage.setItem("haru.team", JSON.stringify(staff));
      localStorage.setItem("haru.v1." + plan.month, JSON.stringify(plan));
      history.replaceState({ page: 0, month: plan.month }, "");
    },
    [
      {
        ...initial(month, staff),
        phase: "open",
        start: "2020-01-01",
        end: "2099-01-01",
        min: 2,
        ...delta,
      },
      staff,
    ],
  );
  await p.reload();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const as = async (who, page) => {
    await p.getByLabel("체험 계정").selectOption(who);
    await p.getByRole("heading", { level: 1, name: "홈" }).waitFor();
    await p.evaluate((s) => history.replaceState(s, ""), { page, month });
    // 계정은 새로고침하면 관리자로 돌아가므로 기록 이동으로 달을 연다.
    // 뒤로가기를 시험할 수 있게 앞 화면 기록도 하나 남긴다.
    await p.evaluate(
      (s) => {
        history.pushState(s, "");
        history.pushState(null, "");
        history.back();
      },
      { page, month },
    );
    await p
      .locator(".month b")
      .filter({ hasText: month.slice(0, 4) })
      .waitFor();
  };
  const fits = async (name) => {
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `overflow ${width} ${name}`,
    );
    if (process.env.SHOTS && width === 390)
      await p.screenshot({
        path: `${process.env.SHOTS}/c-${name}.png`,
        fullPage: true,
      });
  };
  const plan = () =>
    p.evaluate((m) => JSON.parse(localStorage.getItem("haru.v1." + m)), month);
  return { p, click, as, fits, plan };
}
const request = (dates, must = []) => ({ dates, must, pref: [], notes: {} });
async function schedule(width) {
  // 2027년 1월은 첫 주가 3일이다. 신청한 1일이 들어가고, 고정한 날은 최소 인원보다 우선한다.
  const { p, click, fits, plan } = await start(width, "2027-01", {
    requests: {
      A: request([1, 13]),
      B: request([1, 20]),
      C: request([5], [5]),
      D: request([5], [5]),
    },
    overrides: { 5: 3 },
  });
  await click("가상다 5일 고정");
  await p.getByRole("button", { name: "가상다 5일 고정 해제" }).waitFor();
  await p.getByText(/고정하면 근무 2명으로 최소 3명보다 적습니다/).waitFor();
  await click("가상라 5일 고정");
  await p.getByRole("button", { name: "가상라 5일 고정 해제" }).waitFor();
  await fits("pin");
  await click("신청 마감");
  await click("자동 편성");
  await p.getByText("편성 요약").waitFor();
  let x = await plan();
  assert(x.off.A.includes(1) && x.off.B.includes(1), "1일 신청 반영");
  assert(x.off.C.includes(5) && x.off.D.includes(5), "고정한 휴무");
  assert.deepEqual(
    staff.map((e) => x.off[e.id].length),
    [4, 8, 8, 4],
  );
  await click("확정 및 공개");
  await p.getByText("5일 근무 2명, 최소 3명").waitFor();
  await fits("reason");
  await p.getByLabel(/그대로 공개하는 사유/).fill("고정 휴무가 겹침");
  await click("사유를 남기고 공개");
  await p.getByText("인원 부족으로 남긴 사유: 고정 휴무가 겹침").waitFor();
  x = await plan();
  assert.equal(x.phase, "published");
  await p.close();
}
async function changes(width) {
  const off = { A: [5, 6], B: [12, 14], C: [24, 26], D: [8, 9] };
  const { p, click, as, fits, plan } = await start(width, far, {
    phase: "published",
    off,
    min: 3,
    staff: staff.map((e) => ({ ...e, quota: 2 })),
  });
  const pick = (name, label) =>
    p.getByLabel(new RegExp("^" + name)).selectOption(label);
  const wait = (text) => p.getByText(text).first().waitFor();
  const swap = async () => {
    await as("B", 5);
    // 입력란은 버튼을 눌러야 열리고, 뒤로가기는 창만 닫는다.
    const form = p.locator("dialog[open]");
    assert.equal(await p.getByLabel(/^내 휴무일/).isVisible(), false);
    await click("교환 요청하기");
    await form.waitFor();
    await p.evaluate(() => history.back());
    await form.waitFor({ state: "detached" });
    await p.getByRole("heading", { level: 1, name: "내 요청" }).waitFor();
    await click("교환 요청하기");
    await pick("내 휴무일", "12");
    await pick("바꿀 동료", "C");
    await pick("동료의 휴무일", "24");
    assert(await p.getByRole("button", { name: "요청 보내기" }).isDisabled());
    await p.getByLabel("동료와 이야기해 서로 동의했습니다").check();
    await fits("swap");
    await click("요청 보내기");
    await wait("교환 승인 대기");
  };
  await swap();
  assert.deepEqual((await plan()).off, off);
  // 같은 휴무일은 다시 고를 수 없다.
  assert.deepEqual(
    await p
      .getByLabel(/^내 휴무일/)
      .locator("option")
      .evaluateAll((all) => all.map((o) => o.value)),
    ["0", "14"],
  );
  await as("admin", 6);
  await p.getByLabel("대기 1건").waitFor();
  await wait("날짜별 근무 인원은 그대로입니다.");
  await fits("requests");
  await click("승인");
  await wait("교환 승인");
  let x = await plan();
  assert.deepEqual(
    [x.off.B, x.off.C],
    [
      [14, 24],
      [12, 26],
    ],
  );

  // 긴급 수정: 인원이 부족해도 사유를 적으면 반영된다.
  // 교환과 긴급 수정은 서로 다른 카드다.
  assert.equal(
    await p
      .locator(".card", { hasText: "휴무 교환 요청" })
      .getByText("긴급 수정")
      .count(),
    0,
  );
  await click("근무표 바꾸기");
  await pick("날짜", "12");
  await pick("쉬게 할 직원", "B");
  await wait(/인원이 부족하지만 반영할 수 있습니다/);
  assert(await p.getByRole("button", { name: "근무표에 반영" }).isDisabled());
  await p.getByLabel(/^사유/).fill("독감");
  await fits("urgent");
  await click("근무표에 반영");
  await wait("결근으로 기록");
  x = await plan();
  assert.deepEqual(x.absent.B, [12]);
  assert.deepEqual(x.off.B, [14, 24]);
  await click("근무표");
  await wait("12일 근무 인원 부족");

  // 다른 직원에게는 사유 없이 휴무로만 보인다.
  await as("D", 5);
  await wait("아직 바뀐 내용이 없습니다.");
  assert.equal(await p.getByText("독감").count(), 0);

  // 반려하면 사유가 요청한 직원에게 보인다.
  await as("B", 5);
  await click("교환 요청하기");
  await pick("내 휴무일", "24");
  await pick("바꿀 동료", "D");
  await pick("동료의 휴무일", "8");
  await p.getByLabel("동료와 이야기해 서로 동의했습니다").check();
  await click("요청 보내기");
  await wait("교환 승인 대기");
  await as("admin", 6);
  await click("반려");
  await p.getByLabel(/반려 사유/).fill("행사 날짜");
  await click("반려하기");
  await wait("교환 반려");
  await as("B", 5);
  await wait("사유: 행사 날짜");
  await p.close();
}
async function marks(width) {
  const { p, click, as, plan, fits } = await start(width, far, {
    requests: {},
  });
  await as("B", 1);
  await click("다음");
  // 주말 숫자도 선택하면 흰색이다.
  const sunday = p.locator('.day-grid [data-weekday="7"]').first();
  await sunday.click();
  assert.equal(
    await sunday.locator("b").evaluate((e) => getComputedStyle(e).color),
    "rgb(255, 255, 255)",
  );
  await sunday.click();
  await click("7일 0명 신청");
  await p.getByLabel(/꼭 쉬어야 함/).check();
  await p.waitForTimeout(300);
  await fits("must");
  await click("다음");
  await p.getByText(/꼭 쉬어야 함/).waitFor();
  await click("제출하기");
  await p.waitForFunction(
    (m) =>
      JSON.parse(localStorage.getItem("haru.v1." + m)).requests.B?.must?.[0] ===
      7,
    far,
  );
  assert.deepEqual((await plan()).requests.B.dates, [7]);
  await p.close();
}
try {
  await Promise.all([
    ...[1360, 390, 320].map(changes),
    ...[1360, 390, 320].map(marks),
    ...[390, 320].map(schedule),
  ]);
  console.log("Change checks passed");
} finally {
  await browser.close();
}
