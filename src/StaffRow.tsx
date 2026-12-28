import { useRef, useState } from "react";
import { Pencil, Trash2, X } from "lucide-react";
import { roleNames, type Person } from "./domain";

export const quotaText = (e: Person) =>
  e.role === "part" ? `주 ${e.quota}회 출근` : `월 휴무 ${e.quota}회`;

export function StaffRow({
  person,
  locked,
  save,
  remove,
}: {
  person: Person;
  locked: boolean;
  save: (e: Person) => void;
  remove: () => void;
}) {
  const [draft, edit] = useState(person);
  const dialog = useRef<HTMLDialogElement>(null);
  const max = draft.role === "part" ? 7 : 28;
  const valid =
    Number.isInteger(draft.quota) && draft.quota >= 0 && draft.quota <= max;
  return (
    <div className="staffrow">
      <b>{person.name}</b>
      <span className="role">{roleNames[person.role]}</span>
      <span>{quotaText(person)}</span>
      {!locked && (
        <div className="row-buttons">
          <button
            className="outline"
            aria-label={person.name + " 수정"}
            onClick={() => {
              edit(person);
              dialog.current?.showModal();
            }}
          >
            <Pencil />
            수정
          </button>
          <button
            className="outline remove"
            aria-label={person.name + " 삭제"}
            onClick={() =>
              confirm(
                person.name +
                  "님을 이 달 근무에서 뺄까요? 나중에 다시 추가할 수 있습니다.",
              ) && remove()
            }
          >
            <Trash2 />
            삭제
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="staff-dialog"
        aria-label={person.name + " 직원 수정"}
      >
        <div className="split">
          <h2>{person.name}님 수정</h2>
          <button aria-label="닫기" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <label>
          직책
          <select
            value={draft.role}
            onChange={(ev) =>
              edit({
                ...draft,
                role: ev.target.value as Person["role"],
                quota: ev.target.value === "part" ? 3 : 8,
              })
            }
          >
            {Object.entries(roleNames).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          {draft.role === "part" ? "주 출근 횟수" : "월 휴무 횟수"}
          <input
            type="number"
            min="0"
            max={max}
            value={Number.isNaN(draft.quota) ? "" : draft.quota}
            onChange={(ev) =>
              edit({ ...draft, quota: ev.target.valueAsNumber })
            }
          />
        </label>
        {!valid && <p role="alert">0부터 {max}까지의 숫자를 입력하세요.</p>}
        <div className="dialog-buttons">
          <button className="outline" onClick={() => dialog.current?.close()}>
            취소
          </button>
          <button
            className="primary"
            disabled={!valid}
            onClick={() => {
              save(draft);
              dialog.current?.close();
            }}
          >
            저장
          </button>
        </div>
      </dialog>
    </div>
  );
}
