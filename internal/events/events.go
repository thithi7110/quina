// Package events は Pub/Sub で受け渡しするイベントのペイロード定義。
// like-service / realtime-service の間で共有する。
package events

// LikeEvent は like-events トピックに publish される。
type LikeEvent struct {
	PropertyID string `json:"property_id"`
	LikeCount  int64  `json:"like_count"`
	OccurredAt string `json:"occurred_at"`
}

// ViewEvent は view-events トピックに publish される。
// Delta は閲覧者数の増減（接続=+1 / 切断=-1）。
type ViewEvent struct {
	PropertyID string `json:"property_id"`
	Delta      int64  `json:"delta"`
	OccurredAt string `json:"occurred_at"`
}
