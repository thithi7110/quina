// gateway は grpc-gateway を用いて HTTP/JSON を gRPC へ変換し、
// property-service と like-service へプロキシする。
package main

import (
	"context"
	"log"
	"net/http"

	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"

	likev1 "github.com/naitokenji/quina/gen/go/like/v1"
	propertyv1 "github.com/naitokenji/quina/gen/go/property/v1"
	"github.com/naitokenji/quina/internal/env"
)

func main() {
	ctx := context.Background()

	port := env.Get("PORT", "8080")
	propertyAddr := env.Get("PROPERTY_SERVICE_ADDR", "localhost:8081")
	likeAddr := env.Get("LIKE_SERVICE_ADDR", "localhost:8082")

	mux := runtime.NewServeMux()
	dialOpts := []grpc.DialOption{grpc.WithTransportCredentials(insecure.NewCredentials())}

	if err := propertyv1.RegisterPropertyServiceHandlerFromEndpoint(ctx, mux, propertyAddr, dialOpts); err != nil {
		log.Fatalf("gateway: register property-service: %v", err)
	}
	if err := likev1.RegisterLikeServiceHandlerFromEndpoint(ctx, mux, likeAddr, dialOpts); err != nil {
		log.Fatalf("gateway: register like-service: %v", err)
	}

	handler := withCORS(mux)

	log.Printf("gateway: listening on :%s (property=%s like=%s)", port, propertyAddr, likeAddr)
	if err := http.ListenAndServe(":"+port, handler); err != nil {
		log.Fatalf("gateway: serve: %v", err)
	}
}

// withCORS はフロント（Vercel / localhost:3000）からの呼び出しを許可する。
func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
