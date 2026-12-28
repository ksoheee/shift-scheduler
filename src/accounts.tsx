import { useState, useEffect, useRef } from "react";
import {
  CalendarCheck2,
  CircleCheck,
  UserPlus,
  UserRound,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowLeft,
  QrCode,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { adminLink, db, invite, staffKey, session } from "./store";
import { roleNames, type Person, type RosterAction } from "./domain";
type View = "login" | "register" | "forgot" | "reset";
const headings = {
  login: "관리자 로그인",
  register: "관리자 가입",
  forgot: "비밀번호 찾기",
  reset: "새 비밀번호 설정",
};
const errorText = (code?: string) => {
  switch (code) {
    case "email_not_confirmed":
      return "메일함에서 이메일 인증을 먼저 완료해 주세요.";
    case "email_address_not_authorized":
      return "이 주소로는 아직 인증 메일을 보낼 수 없습니다. 운영자에게 메일 발송 설정을 요청하세요.";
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
  const [screen, set] = useState<View>(adminLink ? "register" : "login"),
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
              ? "가입한 뒤 메일함에서 인증하면 바로 관리자로 시작합니다. 이미 계정이 있으면 로그인하세요."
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
                          options: {
                            emailRedirectTo: redirectTo,
                            // 다른 기기에서 인증해도 이어서 가입을 마친다.
                            data: {
                              admin_link: adminLink,
                              name: String(form.get("name")).trim(),
                            },
                          },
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
                  // 관리자로 시작하는 기기에서는 직원 연결을 쓰지 않는다.
                  if (adminLink && mode !== "forgot")
                    localStorage.removeItem(staffKey);
                  if (mode === "reset") {
                    done();
                    return;
                  }
                  if (!login) {
                    change("login");
                    msg(
                      register
                        ? "인증 메일을 보냈습니다. 메일함과 스팸함에서 링크를 눌러 주세요. 이미 가입한 이메일이면 로그인하세요."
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
                {register && (
                  <label>
                    이름
                    <div>
                      <UserRound />
                      <input
                        name="name"
                        autoComplete="name"
                        maxLength={50}
                        pattern=".*\S.*"
                        placeholder="근무표에 나올 이름"
                        required
                      />
                    </div>
                  </label>
                )}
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
                <button
                  disabled={pending}
                  onClick={() =>
                    adminLink
                      ? change("register")
                      : msg(
                          "관리자 가입은 링크로만 할 수 있습니다. 기존 관리자에게 가입 링크를 요청하세요.",
                        )
                  }
                >
                  관리자 가입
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
const failure = (e: { code?: string; message: string }) =>
  e.code === "P0001"
    ? e.message
    : "처리하지 못했습니다. 직원 정보와 DB 설정을 확인하세요.";

export function StaffForm({
  setup,
  onAdd,
}: {
  setup?: boolean;
  onAdd: (person: Person) => void;
}) {
  const [job, choose] = useState<Person["role"]>("staff"),
    [pending, wait] = useState(false),
    [note, msg] = useState(""),
    [done, finish] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  function clear() {
    finish("");
    msg("");
  }
  async function add(form: HTMLFormElement) {
    if (pending) return;
    const fields = new FormData(form);
    const person = {
      name: String(fields.get("name")).trim(),
      role: job,
      quota: Number(fields.get("quota")),
    };
    wait(true);
    msg("");
    try {
      const r = await db!.rpc("add_staff", {
        employee_name: person.name,
        job,
        target: person.quota,
      });
      if (r.error) return msg(failure(r.error));
      onAdd({ ...person, id: r.data });
      choose("staff");
      finish(person.name);
    } catch {
      msg("결과를 확인하지 못했습니다. 새로고침해 명단을 확인하세요.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button className="primary" onClick={() => dialog.current?.showModal()}>
        <UserPlus />
        직원 등록
      </button>
      <dialog
        ref={dialog}
        className="staff-dialog"
        aria-label="직원 등록"
        onClose={clear}
      >
        <div className="split">
          <h2>{done ? "등록 완료" : "직원 등록"}</h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {done ? (
          <>
            <p className="done" role="status">
              <CircleCheck />
              {done}님을 등록했습니다.
            </p>
            <p>
              {setup
                ? "이번 달 근무에 바로 참여합니다."
                : "다음 달부터 참여할 수 있습니다."}{" "}
              접속 링크는 링크와 QR에서 발급하세요.
            </p>
            <div className="dialog-buttons">
              <button className="outline" onClick={clear}>
                한 명 더 등록
              </button>
              <button
                autoFocus
                className="primary"
                onClick={() => dialog.current?.close()}
              >
                완료
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void add(e.currentTarget);
            }}
          >
            <p>
              {setup
                ? "등록하면 이번 달 근무에 바로 참여합니다."
                : "이미 신청을 받기 시작한 달에는 들어가지 않고, 다음 달부터 참여할 수 있습니다."}
            </p>
            <fieldset disabled={pending}>
              <label>
                이름
                <input
                  autoFocus
                  required
                  name="name"
                  maxLength={50}
                  placeholder="이름"
                />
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
                {job === "part" ? "주 출근 횟수" : "월 휴무 횟수"}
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
              {note && <p role="alert">{note}</p>}
              <div className="dialog-buttons">
                <button
                  type="button"
                  className="outline"
                  onClick={() => dialog.current?.close()}
                >
                  취소
                </button>
                <button className="primary">
                  {pending ? "저장 중…" : "등록하기"}
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </dialog>
    </>
  );
}

type Status = {
  // 운영자는 관리자가 아직 없을 때만 링크를 만들 수 있다.
  can: boolean;
  links: number;
  admins: { id: string; name: string; email: string }[];
};
export function Admins({ me }: { me: string }) {
  const [state, set] = useState<Status>(),
    [pending, wait] = useState(false),
    [note, msg] = useState(""),
    [copied, copy] = useState(""),
    [link, show] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  async function read(quiet = false) {
    const r = await db!.rpc("admin_status");
    if (!r.error) set(r.data);
    else if (!quiet) msg("관리자 명단을 불러오지 못했습니다. 새로고침하세요.");
  }
  useEffect(() => {
    void read();
    // 링크를 받은 사람이 가입하면 명단에 바로 보이게 한다.
    const timer = setInterval(() => document.hidden || read(true), 5000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (link) dialog.current?.showModal();
  }, [link]);
  async function change(cancel = false) {
    if (
      pending ||
      (cancel && !confirm("아직 쓰지 않은 관리자 가입 링크를 모두 취소할까요?"))
    )
      return;
    wait(true);
    msg("");
    copy("");
    try {
      const r = await db!.rpc(
        cancel ? "cancel_admin_links" : "create_admin_link",
      );
      if (r.error) return msg(failure(r.error));
      if (cancel) msg("가입 링크를 취소했습니다.");
      else show(location.origin + "/#admin=" + r.data);
      await read();
    } catch {
      msg("결과를 확인하지 못했습니다. 새로고침한 뒤 다시 시도하세요.");
    } finally {
      wait(false);
    }
  }
  const guide = `하루표 관리자 가입 링크입니다. 7일 안에 한 번만 쓸 수 있습니다.
${link}
1. 링크를 열어 이름, 이메일, 비밀번호를 입력합니다.
2. 메일로 온 인증 링크를 누르면 바로 시작합니다.`;
  return (
    <section className="card config">
      <div className="split">
        <h2>관리자 명단</h2>
        {state?.can && (
          <button
            className="primary"
            disabled={pending}
            onClick={() => change()}
          >
            <UserPlus />
            가입 링크 만들기
          </button>
        )}
      </div>
      <p>
        {state && !state.can
          ? "관리자를 더 추가하려면 관리자가 가입 링크를 만들면 됩니다."
          : "함께 관리할 사람에게 가입 링크를 보내세요. 가입한 사람은 근무표와 직원 정보를 모두 볼 수 있습니다."}
      </p>
      {note && (
        <p className="note" role="status">
          {note}
        </p>
      )}
      {!state
        ? !note && <p>불러오는 중…</p>
        : !state.admins.length && <p>아직 가입한 관리자가 없습니다.</p>}
      {state?.admins.map((a) => (
        <div className="linkRow" key={a.id}>
          <b>
            {a.name}
            {a.id === me && " (나)"}
          </b>
          <small>{a.email}</small>
        </div>
      ))}
      {state?.can && !!state.links && (
        <div className="linkRow">
          <small>아직 쓰지 않은 가입 링크 {state.links}개</small>
          <button disabled={pending} onClick={() => change(true)}>
            모두 취소
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="staff-dialog"
        aria-label="관리자 가입 링크"
        onClose={() => show("")}
      >
        <div className="split">
          <h2>가입 링크를 만들었습니다</h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          관리자가 될 사람에게만 직접 보내 주세요. 이 창을 닫으면 링크를 다시 볼
          수 없습니다.
        </p>
        <textarea
          aria-label="보낼 안내"
          readOnly
          rows={9}
          value={guide}
          onFocus={(e) => e.target.select()}
        />
        {copied && <p role="status">{copied}</p>}
        <div className="dialog-buttons">
          <button className="outline" onClick={() => dialog.current?.close()}>
            닫기
          </button>
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(guide);
                copy("안내를 복사했습니다. 카톡 등에 붙여 넣으세요.");
              } catch {
                copy("안내 글을 눌러 직접 복사하세요.");
              }
            }}
          >
            안내 복사
          </button>
        </div>
      </dialog>
    </section>
  );
}

export function StaffLinks({
  onChange,
}: {
  onChange: (person: Person, action: RosterAction) => void;
}) {
  const [items, list] = useState<Entry[]>(),
    [pending, wait] = useState(false),
    [note, msg] = useState(""),
    [copied, copy] = useState(""),
    [issued, show] = useState<{ name: string; url: string; qr: string }>();
  const dialog = useRef<HTMLDialogElement>(null);
  async function read(quiet = false) {
    const r = await db!.rpc("staff_status");
    if (r.error)
      quiet || msg("직원 목록을 불러오지 못했습니다. 새로고침하세요.");
    else list(r.data);
  }
  useEffect(() => {
    void read();
    // 직원이 링크로 연결하면 상태가 바뀌어 보이게 한다.
    const timer = setInterval(() => document.hidden || read(true), 5000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (issued) dialog.current?.showModal();
  }, [issued]);
  async function change(item: Entry, block = false) {
    if (pending) return;
    if (
      (block || ["연결됨", "접속 대기"].includes(item.status)) &&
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
    copy("");
    try {
      const r = block
        ? await db!.rpc("disable_staff", { employee: item.id })
        : await db!.rpc("issue_staff_link", {
            employee: item.id,
            employee_name: item.name,
            job: item.role,
            target: item.quota,
          });
      if (r.error) return msg(failure(r.error));
      const { status, ...person } = item;
      onChange(person, block ? "block" : status === "차단" ? "add" : "reissue");
      if (block) msg("접속을 차단했습니다.");
      else {
        const url = location.origin + "/#staff=" + r.data.token;
        show({
          name: item.name,
          url,
          qr: await QRCode.toDataURL(url, { width: 300, margin: 4 }),
        });
      }
      await read();
    } catch {
      msg("목록을 새로 확인한 뒤 필요하면 재발급하세요.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="card config">
      <h2>링크와 QR 발급</h2>
      <p>
        직원마다 하나씩 발급해 본인에게만 전달하세요. 링크는 24시간 안에 한 번만
        쓸 수 있습니다.
      </p>
      {note && (
        <p className="note" role="status">
          {note}
        </p>
      )}
      {!items ? (
        !note && <p>불러오는 중…</p>
      ) : !items.length ? (
        <p>등록된 직원이 없습니다. 직원 명단에서 먼저 등록하세요.</p>
      ) : (
        items.map((i) => (
          <div className="linkRow" key={i.id}>
            <b>{i.name}</b>
            <small>
              {roleNames[i.role]}, {i.status}
            </small>
            <button
              className={i.status === "미연결" ? "primary" : "outline"}
              aria-label={i.name + " 링크와 QR 발급"}
              disabled={pending}
              onClick={() => change(i)}
            >
              <QrCode />
              {i.status === "차단"
                ? "차단 해제 및 발급"
                : i.status === "미연결"
                  ? "링크와 QR 발급"
                  : "재발급"}
            </button>
            {i.status !== "차단" && (
              <button
                aria-label={i.name + " 차단"}
                disabled={pending}
                onClick={() => change(i, true)}
              >
                차단
              </button>
            )}
          </div>
        ))
      )}
      <dialog
        ref={dialog}
        className="link-dialog"
        aria-label="직원 전용 링크와 QR"
        onClose={() => show(undefined)}
      >
        {issued && (
          <div className="issued">
            <div className="split">
              <h2>{issued.name}님 링크</h2>
              <button aria-label="닫기" onClick={() => dialog.current?.close()}>
                <X />
              </button>
            </div>
            <p>본인에게만 전달하세요. 이 창을 닫으면 다시 볼 수 없습니다.</p>
            {location.protocol !== "https:" && (
              <p role="alert">
                로컬 테스트용입니다. 다른 기기에서 사용하려면 배포 주소에서 다시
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
            {copied && <p role="status">{copied}</p>}
            <div className="fields">
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(issued.url);
                    copy("링크를 복사했습니다.");
                  } catch {
                    copy("링크 입력란에서 직접 복사하세요.");
                  }
                }}
              >
                링크 복사
              </button>
              <a download="haru-qr.png" href={issued.qr}>
                QR 저장
              </a>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
