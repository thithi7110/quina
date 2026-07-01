// like-service はいいねのトグルと一覧を提供し、変更を Pub/Sub に publish する gRPC サーバ。
package main

import (
	"context"
	"log"
	"net"

	"cloud.google.com/go/pubsub"
	"google.golang.org/grpc"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/reflection"

	likev1 "github.com/naitokenji/quina/gen/go/like/v1"
	"github.com/naitokenji/quina/internal/db"
	"github.com/naitokenji/quina/internal/env"
	"github.com/naitokenji/quina/internal/pubsubutil"
)

func main() {
	ctx := context.Background()

	port := env.Get("PORT", "8082")
	databaseURL := env.MustGet("DATABASE_URL")

	pool, err := db.Connect(ctx, databaseURL)
	if err != nil {
		log.Fatalf("like-service: %v", err)
	}
	defer pool.Close()

	// Pub/Sub（任意）。PUBSUB_PROJECT_ID が未設定なら publish 無しで動作する。
	var likesTopic *pubsub.Topic
	if projectID := env.Get("PUBSUB_PROJECT_ID", ""); projectID != "" {
		client, err := pubsubutil.NewClient(ctx, projectID)
		if err != nil {
			log.Fatalf("like-service: pubsub client: %v", err)
		}
		defer client.Close()

		topicID := env.Get("LIKE_EVENTS_TOPIC", "like-events")
		likesTopic, err = pubsubutil.EnsureTopic(ctx, client, topicID)
		if err != nil {
			log.Fatalf("like-service: ensure topic: %v", err)
		}
		log.Printf("like-service: publishing to topic %q", topicID)
	}

	lis, err := net.Listen("tcp", ":"+port)
	if err != nil {
		log.Fatalf("like-service: listen: %v", err)
	}

	grpcServer := grpc.NewServer()
	likev1.RegisterLikeServiceServer(grpcServer, newServer(newRepository(pool), likesTopic))

	healthServer := health.NewServer()
	healthpb.RegisterHealthServer(grpcServer, healthServer)
	healthServer.SetServingStatus("", healthpb.HealthCheckResponse_SERVING)

	reflection.Register(grpcServer)

	log.Printf("like-service: listening on :%s", port)
	if err := grpcServer.Serve(lis); err != nil {
		log.Fatalf("like-service: serve: %v", err)
	}
}
