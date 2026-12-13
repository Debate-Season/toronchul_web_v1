"use client";

import { useState } from "react";

/** 타임라인 카드가 그리는 전개 — `GET /api/v1/issue/events` 의 `developments` 항목과 같은 모양 */
export interface DevelopmentView {
  developmentId: number;
  /** `yyyy-MM-dd`. 날짜 없는 전개는 null — 백엔드가 목록 뒤에 둔다 */
  date: string | null;
  /** 한 문장 */
  text: string;
  /** 근거 기사 수 */
  mediaCount: number;
}

/** 처음에 보이는 전개 수. 최근 것부터 남기고 이전 것은 접는다 */
const VISIBLE = 3;

/** `yyyy-MM-dd` → `M.d` — 사건 날짜(yy.M.d) 아래라 연도는 뺀다. 해가 다르면 연도까지 */
function devDate(date: string, eventDate: string | null): string {
  const [y, m, d] = date.split("-");
  const sameYear = eventDate?.slice(0, 4) === y;
  return sameYear ? `${Number(m)}.${Number(d)}` : `${y.slice(2)}.${Number(m)}.${Number(d)}`;
}

/**
 * 사건 카드 안의 전개(후속 소식) 목록 (백엔드 PR #238). 날짜 오름차순 그대로 위에서 아래로
 * 흐른다. 전개가 많으면 최근 {@link VISIBLE}개만 보이고 이전 것은 버튼으로 편다. 접힌 전개도
 * CSS 로만 숨겨 서버 HTML 에는 모두 들어간다 — 크롤러가 읽는 본문이다.
 */
export default function EventDevelopments({
  developments,
  eventDate,
  active,
}: {
  developments: DevelopmentView[];
  eventDate: string | null;
  /** 강조된 사건이면 글자를 밝게 */
  active: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (developments.length === 0) return null;

  const hidden = expanded ? 0 : Math.max(0, developments.length - VISIBLE);

  return (
    <div className="flex flex-col gap-2">
      {hidden > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(true);
          }}
          className="w-fit text-caption-12 text-text-secondary underline underline-offset-2"
        >
          이전 전개 {hidden}개 더 보기
        </button>
      )}
      <ol aria-label="전개" className="flex flex-col gap-2 border-l border-border pl-3">
        {developments.map((d, i) => (
          <li
            key={d.developmentId}
            className={`flex-col gap-0.5 ${i < hidden ? "hidden" : "flex"}`}
          >
            <span className="flex items-center gap-1 text-caption-12 text-text-secondary">
              {d.date && <time dateTime={d.date}>{devDate(d.date, eventDate)}</time>}
              {d.date && d.mediaCount > 0 && <span aria-hidden="true">·</span>}
              {d.mediaCount > 0 && <span>기사 {d.mediaCount}건</span>}
            </span>
            <p
              className={`text-body-14 ${active ? "text-text-primary" : "text-text-secondary"}`}
            >
              {d.text}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
