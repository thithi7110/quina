// property-service は物件CRUDを提供する gRPC サーバ。
package main

import (
	"context"
	"log"
	"net"

	"google.golang.org/grpc"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/reflection"

	propertyv1 "github.com/naitokenji/quina/gen/go/property/v1"
	"github.com/naitokenji/quina/internal/db"
	"github.com/naitokenji/quina/internal/env"
)

func main() {
	ctx := context.Background()

	port := env.Get("PORT", "8081")
	databaseURL := env.MustGet("DATABASE_URL")

	pool, err := db.Connect(ctx, databaseURL)
	if err != nil {
		log.Fatalf("property-service: %v", err)
	}
	defer pool.Close()

	lis, err := net.Listen("tcp", ":"+port)
	if err != nil {
		log.Fatalf("property-service: listen: %v", err)
	}

	grpcServer := grpc.NewServer()
	propertyv1.RegisterPropertyServiceServer(grpcServer, newServer(newRepository(pool)))

	// Cloud Run / grpc-gateway のヘルスチェック用。
	healthServer := health.NewServer()
	healthpb.RegisterHealthServer(grpcServer, healthServer)
	healthServer.SetServingStatus("", healthpb.HealthCheckResponse_SERVING)

	reflection.Register(grpcServer)

	log.Printf("property-service: listening on :%s", port)
	if err := grpcServer.Serve(lis); err != nil {
		log.Fatalf("property-service: serve: %v", err)
	}
}
