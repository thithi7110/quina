// realtime-service の SSE エンドポイントを購読するヘルパー。

import { PropertyEvent } from "./types";

const REALTIME_URL =
  process.env.NEXT_PUBLIC_REALTIME_URL ?? "http://localhost:8083";

export interface RealtimeHandlers {
  onLike?: (likeCount: number) => void;
  onViewCount?: (viewCount: number) => void;
  onError?: (err: Event) => void;
}

// subscribeProperty は物件のイベントを購読し、購読解除関数を返す。
export function subscribeProperty(
  propertyId: string,
  clientId: string,
  handlers: RealtimeHandlers
): () => void {
  const url = `${REALTIME_URL}/v1/properties/${propertyId}/events?client_id=${encodeURIComponent(
    clientId
  )}`;
  const source = new EventSource(url);

  source.onmessage = (e) => {
    try {
      const ev = JSON.parse(e.data) as PropertyEvent;
      if (ev.type === "EVENT_TYPE_LIKE" && handlers.onLike) {
        handlers.onLike(Number(ev.likeCount ?? 0));
      } else if (ev.type === "EVENT_TYPE_VIEW_COUNT" && handlers.onViewCount) {
        handlers.onViewCount(Number(ev.viewCount ?? 0));
      }
    } catch {
      // パースできないイベントは無視。
    }
  };

  source.onerror = (err) => {
    handlers.onError?.(err);
  };

  return () => source.close();
}

export interface LikeStreamHandlers {
  onLike?: (propertyId: string, likeCount: number) => void;
  onError?: (err: Event) => void;
}

// subscribeLikeEvents は全物件のいいねイベントをまとめて購読する（一覧・管理画面向け）。
// 物件詳細の購読と違い、閲覧者数のカウントには影響しない。
export function subscribeLikeEvents(handlers: LikeStreamHandlers): () => void {
  const source = new EventSource(`${REALTIME_URL}/v1/like-events`);

  source.onmessage = (e) => {
    try {
      const ev = JSON.parse(e.data) as PropertyEvent;
      if (ev.type === "EVENT_TYPE_LIKE" && handlers.onLike) {
        handlers.onLike(ev.propertyId, Number(ev.likeCount ?? 0));
      }
    } catch {
      // パースできないイベントは無視。
    }
  };

  source.onerror = (err) => {
    handlers.onError?.(err);
  };

  return () => source.close();
}
