import { cache } from "react";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ApiError } from "@/lib/api/client";
import {
  fetchIssueDetail,
  isIndexableIssueStatus,
  type IssueDetailResponse,
} from "@/lib/api/issue";
import { fetchIssueMap } from "@/lib/api/issueMap";
import { fetchIssueRoom } from "@/lib/api/room";
import { fetchIssueTimeline } from "@/lib/api/article";
import { fetchIssueMedia } from "@/lib/api/issueMedia";
import { fetchIssueWiki, isPublishedWiki, type PublishedWiki } from "@/lib/api/wiki";
import { issueHref, parseEntityId } from "@/lib/routes";
import {
  SITE_NAME,
  breadcrumbJsonLd,
  buildMetadata,
  issueJsonLd,
  laterOf,
  toDescription,
} from "@/lib/seo";
import { WIKI_CREDIT_TEXT, wikiSummaryFromMarkdown } from "@/lib/wikiText";
import JsonLd from "@/components/seo/JsonLd";
import IssueWiki from "@/components/wiki/IssueWiki";
import EventTimeline from "@/components/issue/EventTimeline";
import IssueRelatedMedia from "@/components/issue/IssueRelatedMedia";
import IssueDetailView from "./IssueDetailView";

type Params = { params: Promise<{ id: string }> };

/**
 * 경로 판정 + 이슈 조회. `generateMetadata` 와 페이지가 같은 요청 안에서 한 번만 부른다.
 * SSR 호출은 토큰 없이 한다 — `apiFetch` 의 401 분기가 브라우저 전용이다.
 */
const loadIssue = cache(async (segment: string): Promise<{
  issueId: number;
  detail: IssueDetailResponse;
}> => {
  const parsed = parseEntityId(segment);
  if (!parsed) notFound();
  if (parsed.segment !== segment) permanentRedirect(issueHref(parsed.id));

  const detail = await fetchIssueDetail(parsed.id).catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  });
  // 없는 이슈를 200 + title null 로 주던 시절과 404 를 주는 시절(백엔드 PR #215) 모두 대응
  if (!detail.title || !isIndexableIssueStatus(detail.status)) notFound();
  return { issueId: parsed.id, detail };
});

/**
 * 위키 상태. `missing` 은 "게시본이 없다고 확인됨", `unknown` 은 "조회 실패" 다 — 둘을
 * 구분해야 백엔드가 잠깐 실패했을 때 색인 신호가 꺼졌다 켜지지 않는다(flapping 방지).
 */
type WikiState =
  | { kind: "published"; wiki: PublishedWiki }
  | { kind: "missing" }
  | { kind: "unknown" };

const loadWikiState = cache(async (issueId: number): Promise<WikiState> => {
  try {
    const wiki = await fetchIssueWiki(issueId);
    return isPublishedWiki(wiki) ? { kind: "published", wiki } : { kind: "missing" };
  } catch {
    return { kind: "unknown" };
  }
});

/** 게시된 위키. 없거나 조회에 실패하면 undefined — 위키 없이도 페이지는 성립한다 */
const loadWiki = cache(async (issueId: number): Promise<PublishedWiki | undefined> => {
  const state = await loadWikiState(issueId);
  return state.kind === "published" ? state.wiki : undefined;
});

/** 이슈 생성일은 상세 응답에 없어 목록에서 찾는다. 실패해도 페이지는 그린다 */
const loadIssueCreatedAt = cache(async (issueId: number) => {
  const list = await fetchIssueMap().catch(() => []);
  return list.find((issue) => issue.issueId === issueId)?.createdAt;
});

function describe(detail: IssueDetailResponse, wiki?: PublishedWiki): string {
  // 위키가 있으면 이슈를 설명하는 첫 문단이 가장 좋은 설명이다(PRD v1.0.0 §5)
  // 백엔드 요약이 우선, 없으면(수동 리비전 등) 본문 첫 문단
  const summary = wiki && (wiki.summary ?? wikiSummaryFromMarkdown(wiki.content, 155));
  if (summary) return toDescription(summary);
  const topics = detail.chatRoomMap.map((room) => room.title);
  if (topics.length === 0) {
    return toDescription(`${detail.title} — ${SITE_NAME}에서 이 이슈의 토론을 확인하세요.`);
  }
  // 주제는 대개 물음표로 끝난다 — 마침표를 덧붙여 "?." 가 되지 않게
  const list = topics.join(" · ");
  const end = /[.?!]$/.test(list) ? "" : ".";
  return toDescription(
    `${detail.title} 이슈의 토론 주제 ${topics.length}개: ${list}${end} 주제별 찬반 현황을 확인하고 의견을 남겨 보세요.`,
  );
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const { issueId, detail } = await loadIssue(id);
  const state = await loadWikiState(issueId);
  const wiki = state.kind === "published" ? state.wiki : undefined;
  return buildMetadata({
    title: detail.title,
    description: describe(detail, wiki),
    path: issueHref(issueId),
    type: "article",
    // 위키가 없다고 **확인된** 이슈는 색인하지 않는다 — 이슈가 막 생겨 본문이 비어 있는 단계다.
    // 조회 실패(unknown)는 색인을 유지한다. 위키가 게시되면 다음 렌더부터 자동으로 풀린다
    indexable: state.kind !== "missing",
  });
}

/**
 * 이슈 상세 — `/issue/{b36}` (PRD v0.9.0 §4.2, §5.1).
 *
 * 본문은 서버가 받아 둔 데이터로 첫 렌더부터 그린다(크롤러가 읽는 HTML). 대문자는
 * 308 으로 소문자형에, 별칭·잘못된 문자·없는 이슈·미노출 상태는 404. 레거시
 * `/issue/{b36}/{slug}` 는 `next.config.ts` 의 redirects 가 이 경로로 넘긴다.
 */
export default async function IssuePage({ params }: Params) {
  const { id } = await params;
  const { issueId, detail } = await loadIssue(id);
  const [room, createdAt, wiki, timeline, media] = await Promise.all([
    // 토론 주제 목록은 없어도 페이지가 성립한다 — 실패하면 클라이언트가 다시 받는다
    fetchIssueRoom(issueId).catch(() => undefined),
    loadIssueCreatedAt(issueId),
    loadWiki(issueId),
    // 첫 페이지(최근 20개 사건)만 서버에서 그린다. 실패하면 타임라인 없이 그린다.
    // 공개 전(DRAFT)·보관(ARCHIVED) 이슈는 404 — 위 loadIssue 가 먼저 걸러 내지만, 상태가
    // 막 바뀐 순간에도 페이지가 깨지지 않게 실패는 모두 "없음" 으로 둔다
    fetchIssueTimeline(issueId, { size: 20 }).catch(() => undefined),
    // 관련 미디어(사건·전개별). 404(미공개)는 null, 그 밖의 실패도 섹션 없이 그린다
    fetchIssueMedia(issueId).catch(() => null),
  ]);

  const path = issueHref(issueId);
  // 가장 늦게 생긴 토론 주제와 위키 갱신 중 늦은 쪽. 위키 updatedAt 은 실제 수정 시각이다
  const dateModified = laterOf(
    detail.chatRoomMap.reduce((acc, r) => laterOf(acc, r.createdAt), createdAt),
    wiki?.updatedAt,
  );

  return (
    <>
      <JsonLd
        data={issueJsonLd({
          path,
          title: detail.title,
          description: describe(detail, wiki),
          datePublished: createdAt,
          dateModified,
          creditText: wiki && WIKI_CREDIT_TEXT,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: SITE_NAME, path: "/" },
          { name: detail.title, path },
        ])}
      />
      {/* key — 다른 이슈로 클라이언트 이동하면 상태를 버리고 새 초기 데이터로 다시 마운트한다 */}
      <IssueDetailView
        key={issueId}
        issueId={issueId}
        initialData={detail}
        initialRoom={room}
        wiki={wiki && <IssueWiki content={wiki.content} updatedAt={wiki.updatedAt} />}
        timeline={timeline && <EventTimeline events={timeline.items} />}
        media={media && <IssueRelatedMedia data={media} />}
      />
    </>
  );
}
