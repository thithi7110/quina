// realtime-service は Pub/Sub の like-events / view-events を購読し、
// SSE で各物件の購読クライアントへリアルタイム配信する。
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"

	"cloud.google.com/go/pubsub"

	"github.com/naitokenji/quina/internal/env"
	"github.com/naitokenji/quina/internal/events"
	"github.com/naitokenji/quina/internal/pubsubutil"
)

func main() {
	ctx := context.Background()

	port := env.Get("PORT", "8083")
	h := newHub()

	var viewTopic *pubsub.Topic

	// Pub/Sub（任意）。未設定ならローカル（単一インスタンス）モードで動作する。
	if projectID := env.Get("PUBSUB_PROJECT_ID", ""); projectID != "" {
		client, err := pubsubutil.NewClient(ctx, projectID)
		if err != nil {
			log.Fatalf("realtime-service: pubsub client: %v", err)
		}
		defer client.Close()

		instanceID := randomID()

		// like-events を購読し、いいね数の変化を配信。
		likeTopicID := env.Get("LIKE_EVENTS_TOPIC", "like-events")
		startLikeConsumer(ctx, client, likeTopicID, instanceID, newRTServer(h, nil))

		// view-events を購読し、閲覧者数の変化を配信。
		viewTopicID := env.Get("VIEW_EVENTS_TOPIC", "view-events")
		vt, err := pubsubutil.EnsureTopic(ctx, client, viewTopicID)
		if err != nil {
			log.Fatalf("realtime-service: ensure view topic: %v", err)
		}
		viewTopic = vt
		startViewConsumer(ctx, client, vt, instanceID, h)

		log.Printf("realtime-service: subscribed to %q and %q (instance=%s)", likeTopicID, viewTopicID, instanceID)
	} else {
		log.Printf("realtime-service: PUBSUB_PROJECT_ID 未設定のためローカルモードで起動")
	}

	srv := newRTServer(h, viewTopic)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/properties/{id}/events", srv.handleSubscribe)
	// 全物件のいいねイベントをまとめて配信（一覧・管理画面向け）。
	mux.HandleFunc("GET /v1/like-events", srv.handleLikeEvents)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})

	log.Printf("realtime-service: listening on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatalf("realtime-service: serve: %v", err)
	}
}

// startLikeConsumer は like-events を購読し、受信ごとに配信する。
func startLikeConsumer(ctx context.Context, client *pubsub.Client, topicID, instanceID string, srv *rtServer) {
	topic, err := pubsubutil.EnsureTopic(ctx, client, topicID)
	if err != nil {
		log.Fatalf("realtime-service: ensure like topic: %v", err)
	}
	subID := "realtime-like-" + instanceID
	sub, err := pubsubutil.EnsureSubscription(ctx, client, subID, topic)
	if err != nil {
		log.Fatalf("realtime-service: ensure like subscription: %v", err)
	}

	go func() {
		err := sub.Receive(ctx, func(_ context.Context, msg *pubsub.Message) {
			msg.Ack()
			var ev events.LikeEvent
			if err := json.Unmarshal(msg.Data, &ev); err != nil {
				log.Printf("realtime-service: bad like event: %v", err)
				return
			}
			srv.applyLikeEvent(ev)
		})
		if err != nil {
			log.Printf("realtime-service: like consumer stopped: %v", err)
		}
	}()
}

// startViewConsumer は view-events を購読し、閲覧者数を更新・配信する。
func startViewConsumer(ctx context.Context, client *pubsub.Client, topic *pubsub.Topic, instanceID string, h *hub) {
	subID := "realtime-view-" + instanceID
	sub, err := pubsubutil.EnsureSubscription(ctx, client, subID, topic)
	if err != nil {
		log.Fatalf("realtime-service: ensure view subscription: %v", err)
	}
	srv := newRTServer(h, nil)

	go func() {
		err := sub.Receive(ctx, func(_ context.Context, msg *pubsub.Message) {
			msg.Ack()
			var ev events.ViewEvent
			if err := json.Unmarshal(msg.Data, &ev); err != nil {
				log.Printf("realtime-service: bad view event: %v", err)
				return
			}
			srv.applyViewEvent(ev.PropertyID, ev.Delta)
		})
		if err != nil {
			log.Printf("realtime-service: view consumer stopped: %v", err)
		}
	}()
}

// randomID はインスタンス固有のサブスクリプション名サフィックスを生成する。
func randomID() string {
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		return "instance"
	}
	return hex.EncodeToString(b)
}
