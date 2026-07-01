package main

import (
	"context"
	"encoding/json"
	"log"
	"time"

	"cloud.google.com/go/pubsub"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	likev1 "github.com/naitokenji/quina/gen/go/like/v1"
	"github.com/naitokenji/quina/internal/events"
)

// server は LikeService の gRPC 実装。
type server struct {
	likev1.UnimplementedLikeServiceServer
	repo       *repository
	likesTopic *pubsub.Topic // nil の場合は publish をスキップ
}

func newServer(repo *repository, likesTopic *pubsub.Topic) *server {
	return &server{repo: repo, likesTopic: likesTopic}
}

func (s *server) ToggleLike(ctx context.Context, req *likev1.ToggleLikeRequest) (*likev1.ToggleLikeResponse, error) {
	if req.GetPropertyId() == "" || req.GetUserId() == "" {
		return nil, status.Error(codes.InvalidArgument, "property_id and user_id are required")
	}

	liked, count, err := s.repo.toggle(ctx, req.GetPropertyId(), req.GetUserId())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "toggle like: %v", err)
	}

	s.publishLikeEvent(ctx, req.GetPropertyId(), count)

	return &likev1.ToggleLikeResponse{Liked: liked, LikeCount: count}, nil
}

func (s *server) ListLikes(ctx context.Context, req *likev1.ListLikesRequest) (*likev1.ListLikesResponse, error) {
	if req.GetPropertyId() == "" {
		return nil, status.Error(codes.InvalidArgument, "property_id is required")
	}
	likes, count, err := s.repo.listLikes(ctx, req.GetPropertyId())
	if err != nil {
		return nil, status.Errorf(codes.Internal, "list likes: %v", err)
	}
	return &likev1.ListLikesResponse{Likes: likes, LikeCount: count}, nil
}

// publishLikeEvent は like-events トピックへ最新のいいね数を通知する。
// publish 失敗は致命的ではないためログのみ（いいね自体は確定済み）。
func (s *server) publishLikeEvent(ctx context.Context, propertyID string, count int64) {
	if s.likesTopic == nil {
		return
	}
	payload, err := json.Marshal(events.LikeEvent{
		PropertyID: propertyID,
		LikeCount:  count,
		OccurredAt: time.Now().UTC().Format(time.RFC3339),
	})
	if err != nil {
		log.Printf("like-service: marshal like event: %v", err)
		return
	}
	result := s.likesTopic.Publish(ctx, &pubsub.Message{Data: payload})
	if _, err := result.Get(ctx); err != nil {
		log.Printf("like-service: publish like event: %v", err)
	}
}
