package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"time"

	"cloud.google.com/go/pubsub"

	realtimev1 "github.com/naitokenji/quina/gen/go/realtime/v1"
	"github.com/naitokenji/quina/internal/events"
)

// rtServer は realtime-service のHTTP（SSE）とPub/Sub消費をまとめる。
type rtServer struct {
	hub       *hub
	viewTopic *pubsub.Topic // 閲覧者数の増減publish先（nilならローカルのみ）
}

func newRTServer(h *hub, viewTopic *pubsub.Topic) *rtServer {
	return &rtServer{hub: h, viewTopic: viewTopic}
}

// handleSubscribe は GET /v1/properties/{id}/events のSSEハンドラ。
func (s *rtServer) handleSubscribe(w http.ResponseWriter, r *http.Request) {
	propertyID := r.PathValue("id")
	if propertyID == "" {
		http.Error(w, "property id is required", http.StatusBadRequest)
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	setSSEHeaders(w)

	c := &client{propertyID: propertyID, send: make(chan []byte, 16)}
	s.hub.add(c)
	s.changeViewCount(r.Context(), propertyID, +1)

	defer func() {
		s.hub.remove(c)
		// 切断時はバックグラウンドctxで -1 を通知（r.Context() は既にcancel済みのため）。
		s.changeViewCount(context.Background(), propertyID, -1)
	}()

	// 接続直後に現在の閲覧者数を送る。
	if payload, err := marshalEvent(&realtimev1.PropertyEvent{
		Type:       realtimev1.EventType_EVENT_TYPE_VIEW_COUNT,
		PropertyId: propertyID,
		ViewCount:  s.hub.currentViewCount(propertyID),
	}); err == nil {
		writeSSE(w, flusher, payload)
	}

	keepAlive := time.NewTicker(15 * time.Second)
	defer keepAlive.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case payload, ok := <-c.send:
			if !ok {
				return
			}
			writeSSE(w, flusher, payload)
		case <-keepAlive.C:
			// コメント行でコネクション維持。
			fmt.Fprintf(w, ": keep-alive\n\n")
			flusher.Flush()
		}
	}
}

// handleLikeEvents は全物件のいいねイベントをまとめて配信するSSEハンドラ。
// 一覧・管理画面向け。閲覧者数（view-events）には一切影響しない。
func (s *rtServer) handleLikeEvents(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	setSSEHeaders(w)

	c := &client{send: make(chan []byte, 32)}
	s.hub.addGlobal(c)
	defer s.hub.removeGlobal(c)

	keepAlive := time.NewTicker(15 * time.Second)
	defer keepAlive.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case payload, ok := <-c.send:
			if !ok {
				return
			}
			writeSSE(w, flusher, payload)
		case <-keepAlive.C:
			fmt.Fprintf(w, ": keep-alive\n\n")
			flusher.Flush()
		}
	}
}

func setSSEHeaders(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("Access-Control-Allow-Origin", "*")
}

func writeSSE(w http.ResponseWriter, flusher http.Flusher, payload []byte) {
	fmt.Fprintf(w, "data: %s\n\n", payload)
	flusher.Flush()
}

// changeViewCount は閲覧者数の増減を通知する。
// Pub/Sub があれば view-events に publish（全インスタンスで反映）、無ければローカルに反映してbroadcast。
func (s *rtServer) changeViewCount(ctx context.Context, propertyID string, delta int64) {
	if s.viewTopic != nil {
		payload, err := json.Marshal(events.ViewEvent{
			PropertyID: propertyID,
			Delta:      delta,
			OccurredAt: time.Now().UTC().Format(time.RFC3339),
		})
		if err != nil {
			log.Printf("realtime-service: marshal view event: %v", err)
			return
		}
		res := s.viewTopic.Publish(ctx, &pubsub.Message{Data: payload})
		if _, err := res.Get(ctx); err != nil {
			log.Printf("realtime-service: publish view event: %v", err)
		}
		return
	}
	// Pub/Sub 無し（ローカルフォールバック）
	s.applyViewEvent(propertyID, delta)
}

// applyLikeEvent は like-events 受信時に呼ばれ、いいね数の変化をbroadcastする。
func (s *rtServer) applyLikeEvent(ev events.LikeEvent) {
	payload, err := marshalEvent(&realtimev1.PropertyEvent{
		Type:       realtimev1.EventType_EVENT_TYPE_LIKE,
		PropertyId: ev.PropertyID,
		LikeCount:  ev.LikeCount,
		OccurredAt: ev.OccurredAt,
	})
	if err != nil {
		log.Printf("realtime-service: marshal like event: %v", err)
		return
	}
	// その物件の詳細購読者と、全物件を購読する一覧購読者の両方へ配信する。
	s.hub.broadcast(ev.PropertyID, payload)
	s.hub.broadcastGlobal(payload)
}

// applyViewEvent は view-events 受信時（またはローカルフォールバック時）に呼ばれ、
// 閲覧者数を更新してbroadcastする。
func (s *rtServer) applyViewEvent(propertyID string, delta int64) {
	count := s.hub.applyViewDelta(propertyID, delta)
	payload, err := marshalEvent(&realtimev1.PropertyEvent{
		Type:       realtimev1.EventType_EVENT_TYPE_VIEW_COUNT,
		PropertyId: propertyID,
		ViewCount:  count,
	})
	if err != nil {
		log.Printf("realtime-service: marshal view event: %v", err)
		return
	}
	s.hub.broadcast(propertyID, payload)
}
