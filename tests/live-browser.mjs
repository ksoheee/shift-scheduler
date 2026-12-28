import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";
import { sample } from "../src/domain.ts";

// 가상 서버로 자동 반영, 요청 순서, 휴대폰 날짜 선택, 운영자 화면을 확인한다.
const root = process.env.ROSTER_BUILD;
assert(root);
const browser = await chromium.launch({
  channel: "chrome",
  chromiumSandbox: true,
});
async function start(admin, operator = false) {
  const phone = { width: 390, height: 844 };
  const p = await browser.newPage({
    viewport: phone,
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(9000);
  p.on("dialog", (d) => d.accept());
  const at = new Date(Date.now() + 9 * 3600e3);
  at.setUTCDate(1);
  at.setUTCMonth(at.getUTCMonth() + 1);
  const month = at.toISOString().slice(0, 7);
  const server = {
    calls: [],
    most: 0,
    invites: [],
    plan: {
      ...sample(),
      month,
      phase: "open",
      start: "2020-01-01",
      end: "2099-01-01",
      mandatory: [],
      overrides: {},
      requests: {},
      off: {},
      version: 1,
      crowded: [],
    },
  };
  let active = 0;
  const user = { id: "boss", email: "demo@example.org" };
  await p.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://localhost:5298")
      return route.fulfill({
        path: join(
          root,
          url.pathname === "/" ? "index.html" : url.pathname.slice(1),
        ),
      });
    if (url.origin !== "https://haru.invalid") return route.abort();
    const method = url.pathname.split("/").pop();
    const body = route.request().postDataJSON();
    server.calls.push(method);
    const reply = {
      admin,
      operator,
      me: admin ? user.id : "C",
      team: admin ? server.plan.staff : [],
      plan: body?.m === month ? server.plan : null,
    };
    if (method === "staff_request") {
      server.plan = structuredClone(server.plan);
      server.plan.version++;
      server.plan.requests.C = { ...body.payload, at: server.plan.version };
    }
    if (method === "invite_admin")
      server.invites.push({
        email: body.address,
        name: body.employee_name,
        joined: false,
      });
    if (method === "cancel_admin_invite") server.invites = [];
    server.most = Math.max(server.most, ++active);
    await new Promise((r) => setTimeout(r, 60));
    active--;
    const data = {
      token: {
        access_token: "fixture",
        refresh_token: "fixture",
        expires_in: 3600,
        user,
        token_type: "bearer",
      },
      user,
      calendar_read: reply,
      staff_calendar_read: reply,
      admin_list: server.invites,
      staff_status: [],
    };
    return route.fulfill({ json: data[method] ?? null }).catch(() => {});
  });
  if (!admin)
    await p.addInitScript(() =>
      localStorage.setItem("haru.staff.https://haru.invalid", "fixture"),
    );
  await p.goto("http://localhost:5298/");
  const click = (name) => p.getByRole("button", { name, exact: true }).tap();
  if (admin) {
    await p.locator("input[name=email]").fill(user.email);
    await p.locator("input[name=password]").fill("fixture-only");
    await click("관리자 로그인");
  }
  const submit = (id, dates) => {
    server.plan = structuredClone(server.plan);
    server.plan.version++;
    server.plan.requests[id] = { dates, pref: [], notes: {} };
  };
  const fits = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  return { p, server, click, submit, fits };
}
async function admin() {
  const { p, server, click, submit } = await start(true);
  await p.getByText("미신청 8명").waitFor();
  // 권한 확인 요청 없이 두 달을 동시에 읽는다.
  assert(!server.calls.includes("claim_membership"));
  assert.equal(server.most, 2);
  // 직원이 신청하면 새로고침 없이 보이고, 입력하던 이름은 남는다.
  await click("직원 관리");
  await click("직원 등록");
  await p.getByPlaceholder("이름", { exact: true }).fill("쓰던 이름");
  submit("B", [3]);
  await p.waitForTimeout(6000);
  assert.equal(
    await p.getByPlaceholder("이름", { exact: true }).inputValue(),
    "쓰던 이름",
  );
  await click("취소");
  await click("홈");
  await p.getByText("미신청 7명").waitFor();
  assert.equal(await p.getByText("미신청자 알림").count(), 0);
  // 고치던 조건은 덮어쓰지 않고 먼저 저장된 내용이 있다고 알린다.
  await click("운영 설정");
  await click("수정하기");
  const min = p.getByLabel("최소 근무 인원", { exact: true });
  await min.fill("2");
  submit("D", [4]);
  await p.getByText(/다른 곳에서 먼저 저장됐습니다/).waitFor();
  assert.equal(await min.inputValue(), "2");
  await p.close();
}
async function staff() {
  const { p, server, click, submit, fits } = await start(false);
  await click("휴무 신청하기");
  const color = (name) =>
    p
      .getByRole("button", { name, exact: true })
      .evaluate((e) => getComputedStyle(e).backgroundColor);
  const settled = () => p.waitForTimeout(300);
  await click("금");
  await settled();
  assert.equal(await color("금"), "rgb(40, 93, 224)");
  await click("다음");
  // 누르는 즉시 진한 파랑이 되고, 다시 누르면 흰색으로 돌아온다.
  const plain = await color("7일 0명 신청");
  await click("7일 0명 신청");
  await settled();
  assert.equal(await color("7일 0명 신청"), "rgb(40, 93, 224)");
  await click("8일 0명 신청");
  await click("8일 0명 신청");
  await settled();
  assert.equal(await color("8일 0명 신청"), plain);
  await p.getByPlaceholder(/사유/).fill("개인 일정");
  if (process.env.DAY_SHOT) await p.screenshot({ path: process.env.DAY_SHOT });
  // 고르는 동안 다른 직원이 신청해도 내 선택은 남고 인원만 바뀐다.
  submit("B", [9]);
  await p.getByRole("button", { name: "9일 1명 신청" }).waitFor();
  assert.equal(await color("7일 0명 신청"), "rgb(40, 93, 224)");
  assert.equal(await p.getByPlaceholder(/사유/).inputValue(), "개인 일정");
  await fits();
  await click("다음");
  await click("제출하기");
  await p.getByText("신청했어요. 마감 전까지 고칠 수 있어요").waitFor();
  assert.deepEqual(server.plan.requests.C.dates, [7]);
  // 근무표가 공개되면 열어 둔 화면에 바로 나온다.
  server.plan = {
    ...server.plan,
    phase: "published",
    off: { C: [7] },
    version: 9,
  };
  await p.getByText(/근무표가 확정됐어요/).waitFor();
  await p.close();
}
async function operator() {
  const { p, server, click, fits } = await start(true, true);
  await p.getByText("운영자", { exact: true }).waitFor();
  assert.deepEqual(await p.locator(".nav button").allTextContents(), [
    "홈",
    "근무표",
    "변경 요청",
    "직원 관리",
    "운영 설정",
  ]);
  await click("직원 관리");
  await click("관리자");
  await p.getByText("아직 초대한 관리자가 없습니다.").waitFor();
  assert.equal(await p.getByLabel("이메일").isVisible(), false);
  await click("관리자 초대");
  await p.getByPlaceholder("이름", { exact: true }).fill("가상 점장");
  await p.getByLabel("이메일").fill("boss@example.org");
  // 실패하면 창과 입력이 남는다.
  await p.route(
    "**/rpc/invite_admin",
    (route) =>
      route.fulfill({
        status: 400,
        json: { code: "P0001", message: "이미 초대한 이메일입니다." },
      }),
    { times: 1 },
  );
  await click("초대하기");
  await p.locator("dialog[open] [role=alert]").waitFor();
  assert.equal(await p.getByLabel("이메일").inputValue(), "boss@example.org");
  await click("초대하기");
  // 완료와 다음 할 일이 창에 바로 보인다.
  await p.getByText("가상 점장님을 초대했습니다.").waitFor();
  await p.getByText("아직 메일은 가지 않았습니다.").waitFor();
  assert.match(
    await p.getByLabel("보낼 안내").inputValue(),
    /관리자 가입을 누르고 boss@example\.org 로 가입/,
  );
  await fits();
  if (process.env.DONE_SHOT)
    await p.screenshot({ path: process.env.DONE_SHOT });
  await click("완료");
  await p.getByText("boss@example.org, 가입 대기").waitFor();
  assert.equal(server.invites[0].name, "가상 점장");
  await fits();
  if (process.env.INVITE_SHOT)
    await p.screenshot({ path: process.env.INVITE_SHOT, fullPage: true });
  await click("가상 점장 초대 취소");
  await p.getByText("초대를 취소했습니다.").waitFor();
  await p.close();
}
try {
  await Promise.all([admin(), staff(), operator()]);
  console.log("Live update checks passed");
} finally {
  await browser.close();
}
