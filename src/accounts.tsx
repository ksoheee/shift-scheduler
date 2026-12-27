import { useState, useEffect } from "react";
import {
  CalendarCheck2,
  UserPlus,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowLeft,
} from "lucide-react";
import QRCode from "qrcode";
import { db, invite, staffKey, session } from "./store";
import { roleNames, type Person, type RosterAction } from "./domain";
type View = "login" | "register" | "forgot" | "reset";
const headings = {
  login: "관리자 로그인",
  register: "최초 관리자 가입",
  forgot: "비밀번호 찾기",
  reset: "새 비밀번호 설정",
};
const errorText = (code?: string) => {
  switch (code) {
    case "email_not_confirmed":
      return "메일함에서 이메일 인증을 먼저 완료해 주세요.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "요청이 많습니다. 잠시 후 다시 시도하세요.";
    case "weak_password":
      return "더 안전한 비밀번호를 사용해 주세요.";
    case "same_password":
      return "기존과 다른 비밀번호를 입력해 주세요.";
    case "invalid_credentials":
      return "이메일 또는 비밀번호를 확인해 주세요.";
    case "signup_disabled":
      return "계정 등록이 비활성화돼 있습니다. 관리자에게 문의하세요.";
    default:
      return "인증 요청을 처리할 수 없습니다. 연결 상태와 입력값을 확인해 주세요.";
  }
};
export function Login({
  recovery,
  done,
}: {
  recovery: boolean;
  done: () => void;
}) {
  const [screen, set] = useState<View>("login"),
    [pending, wait] = useState(false),
    [note, msg] = useState(""),
    [show, peek] = useState(false);
  const mode = recovery ? "reset" : screen,
    login = mode === "login",
    register = mode === "register";
  const change = (v: View) => {
    msg("");
    set(v);
    peek(false);
  };
  const email = mode !== "reset",
    password = mode !== "forgot";
  return (
    <main className="center">
      <section className="card login">
        <strong className="brand">
          <i>
            <CalendarCheck2 />
          </i>
          하루표
        </strong>
        <div>
          <h2>{headings[mode]}</h2>
          <p>
            {register
              ? "사전 등록한 관리자 이메일로 가입하고 메일함에서 인증해 주세요."
              : login
                ? "직원은 가입 없이 관리자가 보낸 전용 링크나 QR로 접속하세요."
                : email
                  ? "가입한 이메일로 비밀번호 재설정 링크를 보내 드립니다."
                  : "다음 로그인에 사용할 비밀번호를 입력하세요."}
          </p>
        </div>
        {!db ? (
          <p role="alert">Supabase 연결 설정이 필요합니다.</p>
        ) : (
          <>
            <form
              key={mode}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!db || pending) return;
                const form = new FormData(e.currentTarget);
                const address = String(form.get("email") || "")
                    .trim()
                    .toLowerCase(),
                  pw = String(form.get("password") || "");
                if (!login && password && pw !== form.get("repeat")) {
                  msg("두 비밀번호가 일치하지 않습니다.");
                  return;
                }
                wait(true);
                msg("");
                try {
                  const redirectTo = location.origin + "/";
                  const { error } = login
                    ? await db.auth.signInWithPassword({
                        email: address,
                        password: pw,
                      })
                    : register
                      ? await db.auth.signUp({
                          email: address,
                          password: pw,
                          options: { emailRedirectTo: redirectTo },
                        })
                      : mode === "forgot"
                        ? await db.auth.resetPasswordForEmail(address, {
                            redirectTo,
                          })
                        : await db.auth.updateUser({ password: pw });
                  if (error) {
                    msg(errorText(error.code));
                    return;
                  }
                  if (mode === "reset") {
                    done();
                    return;
                  }
                  if (!login) {
                    change("login");
                    msg(
                      register
                        ? "가입 가능한 이메일이면 인증 메일이 발송됩니다. 기존 계정은 로그인해 주세요."
                        : "계정이 있다면 메일함에서 재설정 링크를 확인해 주세요.",
                    );
                  }
                } catch {
                  msg(errorText());
                } finally {
                  wait(false);
                }
              }}
            >
              <fieldset disabled={pending} className="authFields">
                {email && (
                  <label>
                    이메일
                    <div>
                      <Mail />
                      <input
                        name="email"
                        type="email"
                        autoComplete="email"
                        placeholder="name@example.com"
                        required
                      />
                    </div>
                  </label>
                )}
                {password && (
                  <label>
                    비밀번호
                    <div>
                      <LockKeyhole />
                      <input
                        type={show ? "text" : "password"}
                        autoComplete={
                          login ? "current-password" : "new-password"
                        }
                        name="password"
                        minLength={login ? 1 : 8}
                        placeholder={login ? "비밀번호 입력" : "8자 이상"}
                        required
                      />
                      <button
                        type="button"
                        aria-label={show ? "비밀번호 숨기기" : "비밀번호 표시"}
                        onClick={() => peek(!show)}
                      >
                        {show ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                  </label>
                )}
                {password && !login && (
                  <label>
                    비밀번호 확인
                    <div>
                      <LockKeyhole />
                      <input
                        type="password"
                        name="repeat"
                        autoComplete="new-password"
                        required
                        placeholder="비밀번호 다시 입력"
                      />
                    </div>
                  </label>
                )}
                {note && (
                  <p role="status" className="note">
                    {note}
                  </p>
                )}
                <button className="primary">
                  {pending
                    ? "처리 중…"
                    : mode === "forgot"
                      ? "재설정 메일 받기"
                      : headings[mode]}
                </button>
              </fieldset>
            </form>
            {login ? (
              <div className="split">
                <button disabled={pending} onClick={() => change("register")}>
                  최초 관리자 가입
                </button>
                <button disabled={pending} onClick={() => change("forgot")}>
                  비밀번호 찾기
                </button>
              </div>
            ) : (
              <button
                disabled={pending}
                onClick={async () => {
                  if (recovery) {
                    await db?.auth.signOut({ scope: "local" });
                    done();
                  }
                  change("login");
                }}
              >
                <ArrowLeft />
                로그인으로 돌아가기
              </button>
            )}
          </>
        )}
      </section>
    </main>
  );
}
export function Connect() {
  const [busy, wait] = useState(false),
    [note, msg] = useState("");
  async function start() {
    if (!db || busy) return;
    wait(true);
    try {
      if ((await db.auth.getSession()).data.session) {
        msg(
          "관리자가 로그인한 브라우저입니다. 직원 본인의 기기에서 열어 주세요.",
        );
        return;
      }
      if (session) {
        const previous = await db.rpc("staff_calendar_read", {
          m: "0001-01",
          session_token: session,
        });
        if (previous.error && previous.error.code !== "P0001") {
          msg("네트워크를 확인하고 다시 시도하세요.");
          return;
        }
        if (!previous.error) {
          msg(
            "이미 연결된 기기입니다. 기존 연결을 해제한 뒤 새 링크를 다시 여세요.",
          );
          return;
        }
      }
      localStorage.setItem(staffKey + ".check", "1");
      localStorage.removeItem(staffKey + ".check");
      const { data, error } = await db.rpc("redeem_staff_link", {
        token: invite,
      });
      if (error) {
        msg(
          error.code === "P0001"
            ? error.message + " 관리자에게 새 링크를 요청하세요."
            : "연결 설정과 네트워크를 확인하세요.",
        );
        return;
      }
      localStorage.setItem(staffKey, data);
      location.reload();
    } catch {
      msg(
        "기기 저장소와 네트워크를 확인하세요. 연결되지 않으면 새 링크를 요청하세요.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <main className="center">
      <section className="card login">
        <strong className="brand">
          <i>
            <CalendarCheck2 />
          </i>
          하루표
        </strong>
        <h2>직원 전용 연결</h2>
        <p>
          본인의 휴대폰에서만 연결하세요. 이 링크는 한 번만 쓸 수 있고, 이
          브라우저에서 90일간 접속할 수 있습니다.
        </p>
        {note && <p role="alert">{note}</p>}
        <button
          className="primary"
          disabled={busy || !db || !/^[a-f0-9]{64}$/.test(invite)}
          onClick={start}
        >
          이 기기에서 시작
        </button>
        {!/^[a-f0-9]{64}$/.test(invite) && <p>링크가 올바르지 않습니다.</p>}
        <a href="/">돌아가기</a>
      </section>
    </main>
  );
}
type Entry = Person & { status: string };
export function Accounts({
  setup,
  onChange,
}: {
  setup: boolean;
  onChange: (person: Person, action: RosterAction) => void;
}) {
  const [items, list] = useState<Entry[]>([]),
    [job, choose] = useState<Person["role"]>("staff"),
    [pending, wait] = useState(false),
    [note, msg] = useState(""),
    [issued, show] = useState<{ name: string; url: string; qr: string }>();
  async function read() {
    const r = await db!.rpc("staff_status");
    if (r.error)
      msg(
        "직원 목록을 불러오지 못했습니다. 직원 링크 SQL 적용 여부를 확인하세요.",
      );
    else list(r.data);
  }
  useEffect(() => {
    void read();
  }, []);
  async function change(item?: Entry, form?: HTMLFormElement, block = false) {
    if (pending) return;
    if (
      item &&
      !confirm(
        item.name +
          "님의 " +
          (block ? "접속을 차단할까요?" : "링크를 새로 발급할까요?") +
          " 기존 링크와 기기 연결이 해제됩니다.",
      )
    )
      return;
    wait(true);
    msg("");
    show(undefined);
    try {
      const fields = form && new FormData(form),
        name = item?.name || String(fields?.get("name")).trim();
      const r = block
        ? await db!.rpc("disable_staff", { employee: item!.id })
        : await db!.rpc("issue_staff_link", {
            employee: item?.id ?? null,
            employee_name: name,
            job,
            target: Number(fields?.get("quota") ?? 0),
          });
      if (r.error) {
        msg(
          r.error.code === "P0001"
            ? r.error.message
            : "처리하지 못했습니다. 직원 정보와 DB 설정을 확인하세요.",
        );
        return;
      }
      const person: Person = item
        ? { id: item.id, name, role: item.role, quota: item.quota }
        : {
            id: r.data.id,
            name,
            role: job,
            quota: Number(fields?.get("quota")),
          };
      const action = block
        ? "block"
        : !item || item.status === "차단"
          ? "add"
          : "reissue";
      onChange(person, action);
      if (!block) {
        const url = location.origin + "/#staff=" + r.data.token;
        show({
          name,
          url,
          qr: await QRCode.toDataURL(url, { width: 300, margin: 4 }),
        });
        if (form) {
          form.reset();
          choose("staff");
        }
      } else msg("접속을 차단했습니다.");
      await read();
    } catch {
      msg("목록을 새로 확인한 뒤 필요하면 재발급하세요.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="accounts">
      <h2>직원 전용 링크</h2>
      <p>
        {setup
          ? "등록하거나 차단을 해제하면 이번 달에 바로 참여합니다. 차단하면 참여 명단에서 제외됩니다."
          : "접수가 시작된 달의 참여 명단은 직원 등록이나 차단으로 바뀌지 않습니다."}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void change(undefined, e.currentTarget);
        }}
      >
        <fieldset className="fields" disabled={pending || !!issued}>
          <label>
            이름
            <input required name="name" maxLength={50} placeholder="이름" />
          </label>
          <label>
            직책
            <select
              value={job}
              onChange={(e) => choose(e.target.value as Person["role"])}
            >
              {Object.entries(roleNames).map(([id, n]) => (
                <option key={id} value={id}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            {job === "part" ? "주 출근" : "월 휴무"}
            <input
              key={job}
              name="quota"
              required
              type="number"
              min={0}
              max={job === "part" ? 7 : 31}
              defaultValue={job === "manager" ? 4 : job === "part" ? 3 : 8}
            />
          </label>
          <button className="primary">
            <UserPlus />
            등록 및 발급
          </button>
        </fieldset>
      </form>
      {issued && (
        <div className="issued">
          <b>{issued.name}님의 일회용 링크 · 24시간 유효</b>
          <p>본인에게만 전달하세요. 이 화면을 닫으면 다시 볼 수 없습니다.</p>
          {location.protocol !== "https:" && (
            <p role="alert">
              로컬 테스트용입니다. 다른 기기에서 사용하려면 HTTPS 배포 후 다시
              발급하세요.
            </p>
          )}
          <img width="210" src={issued.qr} alt="직원 전용 연결 QR 코드" />
          <input
            aria-label="직원 전용 링크"
            readOnly
            value={issued.url}
            onFocus={(e) => e.target.select()}
          />
          <div className="fields">
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(issued.url);
                  msg("링크를 복사했습니다.");
                } catch {
                  msg("링크 입력란에서 직접 복사하세요.");
                }
              }}
            >
              링크 복사
            </button>
            <a download="haru-qr.png" href={issued.qr}>
              QR 저장
            </a>
            <button
              className="outline"
              onClick={() => {
                show(undefined);
                msg("");
              }}
            >
              닫기
            </button>
          </div>
        </div>
      )}
      {note && (
        <p className="note" role="status">
          {note}
        </p>
      )}
      <h3>직원 연결 · {items.length}명</h3>
      {items.map((i) => (
        <div className="linkRow" key={i.id}>
          <b>{i.name}</b>
          <small>
            {roleNames[i.role]} · {i.quota}일 · {i.status}
          </small>
          <button
            className="outline"
            disabled={pending || !!issued}
            onClick={() => change(i)}
          >
            {i.status === "차단" ? "차단 해제 및 발급" : "재발급"}
          </button>
          {i.status !== "차단" && (
            <button
              disabled={pending || !!issued}
              onClick={() => change(i, undefined, true)}
            >
              차단
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
