package main

import (
	"sync"
	"time"

	"google.golang.org/protobuf/encoding/protojson"

	realtimev1 "github.com/naitokenji/quina/gen/go/realtime/v1"
)

// client は1本のSSE接続を表す。send にイベントJSONを流す。
type client struct {
	propertyID string
	send       chan []byte
}

// hub は物件ごとのSSEクライアントと閲覧者数を管理する。
type hub struct {
	mu         sync.RWMutex
	clients    map[string]map[*client]struct{} // propertyID -> clients（物件詳細の購読者）
	global     map[*client]struct{}            // 全物件のいいねイベントを受け取る購読者（一覧画面など）
	viewCounts map[string]int64                // propertyID -> 閲覧者数（view-events から算出）
}

func newHub() *hub {
	return &hub{
		clients:    make(map[string]map[*client]struct{}),
		global:     make(map[*client]struct{}),
		viewCounts: make(map[string]int64),
	}
}

func (h *hub) add(c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.clients[c.propertyID] == nil {
		h.clients[c.propertyID] = make(map[*client]struct{})
	}
	h.clients[c.propertyID][c] = struct{}{}
}

func (h *hub) remove(c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if set, ok := h.clients[c.propertyID]; ok {
		delete(set, c)
		if len(set) == 0 {
			delete(h.clients, c.propertyID)
		}
	}
	close(c.send)
}

// broadcast は指定物件の全クライアントへ payload を送る。詰まっている接続はスキップする。
func (h *hub) broadcast(propertyID string, payload []byte) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.clients[propertyID] {
		select {
		case c.send <- payload:
		default:
			// 受信が追いつかないクライアントはこのイベントを取りこぼす。
		}
	}
}

// addGlobal は全物件のいいねイベントを受け取る購読者を登録する（閲覧者数には影響しない）。
func (h *hub) addGlobal(c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.global[c] = struct{}{}
}

func (h *hub) removeGlobal(c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.global, c)
	close(c.send)
}

// broadcastGlobal は全ての global 購読者へ payload を送る。
func (h *hub) broadcastGlobal(payload []byte) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.global {
		select {
		case c.send <- payload:
		default:
		}
	}
}

// currentViewCount は現在の閲覧者数を返す。
func (h *hub) currentViewCount(propertyID string) int64 {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.viewCounts[propertyID]
}

// applyViewDelta は view-events の増減を反映し、新しい閲覧者数を返す。
func (h *hub) applyViewDelta(propertyID string, delta int64) int64 {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.viewCounts[propertyID] += delta
	if h.viewCounts[propertyID] < 0 {
		h.viewCounts[propertyID] = 0
	}
	return h.viewCounts[propertyID]
}

// marshalEvent は PropertyEvent を protojson（camelCase / enumは文字列）で符号化する。
func marshalEvent(ev *realtimev1.PropertyEvent) ([]byte, error) {
	if ev.OccurredAt == "" {
		ev.OccurredAt = time.Now().UTC().Format(time.RFC3339)
	}
	return protojson.Marshal(ev)
}
