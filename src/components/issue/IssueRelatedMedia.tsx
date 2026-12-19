"use client";

import { useState } from "react";
import type { EventMedia, IssueMediaResponse, MediaItem } from "@/lib/api/issueMedia";

/** 처음에 보이는 사건 묶음 수 */
const EVENTS_VISIBLE = 5;
/** 묶음(사건 보도 · 전개 하나)마다 처음에 보이는 미디어 수 */
const MEDIA_VISIBLE = 3;

const TYPE_LABEL: Record<string, string> = {
  news: "뉴스",
  community: "커뮤니티",
  youtube: "유튜브",
};

/** `yyyy-MM-dd` → `yy.M.d` (타임라인과 같은 표기) */
function shortDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${y.slice(2)}.${Number(m)}.${Number(d)}`;
}

/** 접었다 펴는 버튼 — 버튼 하나로 숨긴 것을 모두 연다 */
function MoreButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-fit text-caption-12 text-text-secondary underline underline-offset-2"
    >
      {label}
    </button>
  );
}

/** 수집 데이터의 URL 이라 http(s) 만 링크로 건다 — 그 밖(`javascript:` 등)은 제목만 보인다 */
function safeHref(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/** 미디어 한 건 — 원문 링크(새 탭, nofollow) + 언론사 · 종류 · 수집일 */
function MediaRow({ item }: { item: MediaItem }) {
  const href = safeHref(item.url);
  const meta = [
    item.press,
    item.type ? (TYPE_LABEL[item.type] ?? null) : null,
    item.collectedAt ? item.collectedAt.slice(0, 10).replace(/-/g, ".") : null,
  ].filter((v): v is string => Boolean(v));

  const title = (
    <span className="line-clamp-2 text-body-14 font-medium text-text-primary">{item.title}</span>
  );
  return (
    <>
      {href ? (
        // 외부 원문을 토론철이 보증하지 않는다 — 위키 외부 링크와 같은 rel
        <a href={href} target="_blank" rel="noopener nofollow" className="hover:underline">
          {title}
        </a>
      ) : (
        title
      )}
      {meta.length > 0 && (
        <span className="text-caption-12 text-text-secondary">{meta.join(" · ")}</span>
      )}
    </>
  );
}

/** 미디어 목록. {@link MEDIA_VISIBLE}개 넘는 것은 CSS 로만 숨긴다 — 서버 HTML 에는 모두 있다 */
function MediaList({ ids, byId }: { ids: number[]; byId: Map<number, MediaItem> }) {
  const [expanded, setExpanded] = useState(false);
  const items = ids
    .map((id) => byId.get(id))
    .filter((m): m is MediaItem => m !== undefined);
  if (items.length === 0) return null;
  const hidden = expanded ? 0 : Math.max(0, items.length - MEDIA_VISIBLE);

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {items.map((m, i) => (
          <li
            key={m.mediaId}
            className={`flex-col gap-0.5 ${i >= items.length - hidden ? "hidden" : "flex"}`}
          >
            <MediaRow item={m} />
          </li>
        ))}
      </ul>
      {hidden > 0 && <MoreButton label={`${hidden}건 더 보기`} onClick={() => setExpanded(true)} />}
    </div>
  );
}

/** 사건 하나의 묶음: 사건 보도 + 근거 미디어가 있는 전개들 */
function EventGroup({ event, byId }: { event: EventMedia; byId: Map<number, MediaItem> }) {
  const devs = event.developments.filter((d) => d.mediaIds.some((id) => byId.has(id)));
  const hasEventMedia = event.mediaIds.some((id) => byId.has(id));

  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex flex-wrap items-baseline gap-2 text-header-18 font-semibold text-text-primary">
        {event.date && (
          <time dateTime={event.date} className="text-caption-12 font-normal text-text-secondary">
            {shortDate(event.date)}
          </time>
        )}
        {event.name}
      </h3>
      {hasEventMedia && (
        <div className="flex flex-col gap-2">
          {devs.length > 0 && <p className="text-caption-12 text-text-secondary">사건 보도</p>}
          <MediaList ids={event.mediaIds} byId={byId} />
        </div>
      )}
      {devs.map((d) => (
        <div key={d.developmentId} className="flex flex-col gap-2 border-l border-border pl-3">
          <p className="text-caption-12 text-text-secondary">
            {d.date && <time dateTime={d.date}>{shortDate(d.date)} · </time>}
            {d.text}
          </p>
          <MediaList ids={d.mediaIds} byId={byId} />
        </div>
      ))}
    </div>
  );
}

/**
 * 이슈의 관련 미디어 — `GET /api/v1/issue/media` (백엔드 PR #238). 위키 본문의 '관련 미디어'
 * 절(안내 한 줄)을 대신한다. 사건 순서는 타임라인과 같고(최신 먼저), 사건마다 사건 보도와
 * 전개별 근거 미디어를 묶는다. 표시 개수는 프론트가 정한다(사건 {@link EVENTS_VISIBLE}개,
 * 묶음마다 {@link MEDIA_VISIBLE}건, 나머지는 더 보기). 미디어가 하나도 없으면 그리지 않는다.
 */
export default function IssueRelatedMedia({ data }: { data: IssueMediaResponse }) {
  const [expanded, setExpanded] = useState(false);
  const byId = new Map(data.media.map((m) => [m.mediaId, m]));
  const groups = data.events.filter(
    (e) =>
      e.mediaIds.some((id) => byId.has(id)) ||
      e.developments.some((d) => d.mediaIds.some((id) => byId.has(id))),
  );
  if (groups.length === 0) return null;
  const hidden = expanded ? 0 : Math.max(0, groups.length - EVENTS_VISIBLE);

  return (
    <section aria-labelledby="related-media-heading" id="related-media" className="scroll-mt-20">
      <div className="mb-4 flex flex-col gap-1">
        <h2 id="related-media-heading" className="text-header-24 font-bold text-text-primary">
          관련 미디어
        </h2>
        <p className="text-caption-12 text-text-secondary">
          이 이슈의 사건·전개를 보도한 미디어 {byId.size}건을 사건·전개별로 묶었습니다.
        </p>
      </div>
      <ol className="flex flex-col gap-6">
        {groups.map((event, i) => (
          <li key={event.eventId} className={i >= groups.length - hidden ? "hidden" : undefined}>
            <EventGroup event={event} byId={byId} />
          </li>
        ))}
      </ol>
      {hidden > 0 && (
        <div className="mt-4">
          <MoreButton label={`사건 ${hidden}개 더 보기`} onClick={() => setExpanded(true)} />
        </div>
      )}
    </section>
  );
}
