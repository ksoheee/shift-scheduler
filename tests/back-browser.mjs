import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";

// 가상 데이터 빌드로 뒤로가기와 입력 보존, 매니저 1명 편성을 확인한다.
const root = process.env.DEMO_BUILD;
assert(root);
const browser = await chromium.launch({
  channel: "chrome",
  chromiumSandbox: true,
});
async function check(width) {
  const p = await browser.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(5000);
  let accept = true;
  const asked = [];
  p.on("dialog", (d) => {
    asked.push(d.type());
    return accept ? d.accept() : d.dismiss();
  });
  await p.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== "http://localhost:5298") return route.abort();
    return route.fulfill({
      path: join(root, u.pathname === "/" ? "index.html" : u.pathname),
    });
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const see = (text) => p.getByText(text, { exact: true }).first().waitFor();
  const back = () => p.evaluate(() => history.back());
  const title = (name) =>
    p.getByRole("heading", { level: 1, name, exact: true }).waitFor();
  const min = p.getByLabel("최소 근무 인원", { exact: true });

  // 설정 중: 화면을 오가도 고친 직원과 조건이 남는다.
  await p.goto("http://localhost:5298/?tour=setup");
  await click("직원 관리");
  await click("강민서 수정");
  await p.locator("dialog[open]").getByLabel("월 휴무 횟수").fill("5");
  await back();
  await p.locator("dialog[open]").waitFor({ state: "detached" });
  await title("직원 관리");
  await click("강민서 수정");
  await p.locator("dialog[open]").getByLabel("월 휴무 횟수").fill("5");
  await click("저장");
  await click("운영 설정");
  await min.fill("2");
  await back();
  await title("직원 관리");
  await see("월 휴무 5회");
  await back();
  await see("이번 달 근무 조건을 정해 주세요");
  await click("운영 설정");
  assert.equal(await min.inputValue(), "2");

  // 로고를 누르면 홈으로 가고, 고치던 조건은 남는다.
  await click("하루표 홈으로");
  await title("홈");
  await click("운영 설정");
  assert.equal(await min.inputValue(), "2");

  // 다른 달로 가면 사라지므로 먼저 묻고, 취소하면 그대로 남는다.
  accept = false;
  asked.length = 0;
  await click("다음 달");
  assert.deepEqual(asked, ["confirm"]);
  assert.equal(await min.inputValue(), "2");
  accept = true;

  // 매니저 1명(휴무 5일)과 직원 2명, 하루 최소 1명도 편성할 수 있다.
  await click("직원 관리");
  for (const name of ["백지훈", "은서진", "표하린", "고태윤", "한소율"])
    await click(name + " 삭제");
  await see("이 달 참여 직원 3명");
  await click("운영 설정");
  await min.fill("1");
  await click("사전 검증");
  await p.getByText(/^편성 가능/).waitFor({ timeout: 20000 });
  await click("근무 조건 설정 완료");
  await p.getByText("수정하기").waitFor({ timeout: 20000 });

  // 신청을 받기 시작한 뒤 고치던 조건도 남는다.
  await click("수정하기");
  await min.fill("2");
  await click("근무표");
  await back();
  await title("근무 조건");
  assert.equal(await min.inputValue(), "2");
  await click("수정 취소");
  await click("수정하기");
  assert.equal(await min.inputValue(), "1");

  // 직원: 신청 단계를 하나씩 되돌아가고 고른 내용이 남는다.
  await p.goto("http://localhost:5298/?tour=crowded");
  await p.getByLabel("체험 계정").selectOption("H");
  await click("휴무 신청하기");
  await click("금");
  await click("다음");
  await click("7일 0명 신청");
  await click("다음");
  await see("신청 내용을 확인해 주세요");
  await back();
  await see("쉬고 싶은 날짜");
  await click("이전");
  await see("선호 휴무 요일");
  assert.equal(
    await p
      .getByRole("button", { name: "금", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await back();
  await title("홈");
  await click("휴무 신청하기");
  await click("다음");
  assert.equal(
    await p.getByRole("button", { name: /^7일/ }).getAttribute("aria-pressed"),
    "true",
  );
  // 새로고침하면 묻고, 보던 화면으로 돌아온다.
  asked.length = 0;
  await p.reload();
  assert.deepEqual(asked, ["beforeunload"]);
  await see("쉬고 싶은 날짜");
  await p.close();
}
try {
  await Promise.all([1360, 390, 320].map(check));
  console.log("Back navigation checks passed");
} finally {
  await browser.close();
}
