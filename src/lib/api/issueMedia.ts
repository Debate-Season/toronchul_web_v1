// 이슈 관련 미디어 — GET /api/v1/issue/media?issue-id= (백엔드 PR #238)
// 필드는 백엔드 `ArticlePublicResponse.IssueMedia` 레코드 기준. 관계는 DB(사건 보도·전개 근거)에서
// 계산된다 — 위키 본문의 '관련 미디어' 절은 안내 한 줄뿐이고, 목록은 이 API 가 정본이다.
import { ApiError, apiFetch } from "./client";

// ── Types ────────────────────────────────────────

/** 전개별 근거 미디어 */
export interface DevelopmentMedia {
  developmentId: number;
  /** `yyyy-MM-dd`. 없으면 null */
  date: string | null;
  text: string;
  mediaIds: number[];
}

/** 사건별 미디어 — 순서는 타임라인과 같다(발생일 내림차순) */
export interface EventMedia {
  eventId: number;
  name: string;
  /** `yyyy-MM-dd`. 없으면 null */
  date: string | null;
  /** 사건 보도 media id (병합으로 흡수된 사건의 보도 포함) */
  mediaIds: number[];
  /** 전개별 미디어, 날짜 오름차순 */
  developments: DevelopmentMedia[];
}

export interface MediaItem {
  mediaId: number;
  title: string;
  url: string | null;
  thumbnail: string | null;
  /** 언론사·채널 */
  press: string | null;
  /** "news" / "community" / "youtube" */
  type: string | null;
  /** `yyyy-MM-dd'T'HH:mm:ss` (Asia/Seoul) */
  collectedAt: string | null;
  /** 이 미디어를 사건 보도로 둔 사건 id */
  eventIds: number[];
  /** 이 미디어를 근거로 둔 전개 id */
  developmentIds: number[];
}

export interface IssueMediaResponse {
  issueId: number;
  events: EventMedia[];
  /** 이 이슈에 걸린 미디어 전체, 수집 최신순. 표시 개수는 프론트가 정한다 */
  media: MediaItem[];
}

// ── API ──────────────────────────────────────────

/**
 * 이슈 관련 미디어 (비로그인 200). 공개 전(DRAFT)·보관(ARCHIVED) 이슈는 404 — 이때는
 * null 을 돌려준다. 그 밖의 실패는 그대로 던진다.
 */
export async function fetchIssueMedia(
  issueId: number,
  token?: string | null,
): Promise<IssueMediaResponse | null> {
  const params = new URLSearchParams();
  params.set("issue-id", String(issueId));
  try {
    return await apiFetch<IssueMediaResponse>(`/api/v1/issue/media?${params.toString()}`, {
      token,
    });
  } catch (err: unknown) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}
