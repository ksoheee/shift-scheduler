import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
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
  const [draft, edit] = useState<Person | null>(null);
  if (!draft)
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
              onClick={() => edit(person)}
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
      </div>
    );
  const max = draft.role === "part" ? 7 : 28;
  const valid =
    Number.isInteger(draft.quota) && draft.quota >= 0 && draft.quota <= max;
  return (
    <div className="staffrow editing">
      <b>{person.name}</b>
      <select
        aria-label="직책"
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
      <label>
        {draft.role === "part" ? "주 출근" : "월 휴무"}{" "}
        <input
          type="number"
          min="0"
          max={max}
          value={Number.isNaN(draft.quota) ? "" : draft.quota}
          onChange={(ev) => edit({ ...draft, quota: ev.target.valueAsNumber })}
        />{" "}
        회
      </label>
      <div className="row-buttons">
        <button className="outline" onClick={() => edit(null)}>
          취소
        </button>
        <button
          className="primary"
          disabled={!valid}
          onClick={() => {
            save(draft);
            edit(null);
          }}
        >
          저장
        </button>
      </div>
    </div>
  );
}
