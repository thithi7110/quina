package main

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	propertyv1 "github.com/naitokenji/quina/gen/go/property/v1"
)

// errNotFound はリポジトリ層で対象が存在しない場合に返す。
var errNotFound = errors.New("property not found")

// server は PropertyService の gRPC 実装。
type server struct {
	propertyv1.UnimplementedPropertyServiceServer
	repo *repository
}

func newServer(repo *repository) *server {
	return &server{repo: repo}
}

// toStatusErr はリポジトリのエラーを適切な gRPC ステータスへ変換する。
func toStatusErr(err error) error {
	switch {
	case errors.Is(err, errNotFound), errors.Is(err, pgx.ErrNoRows):
		return status.Error(codes.NotFound, "property not found")
	default:
		return status.Errorf(codes.Internal, "internal error: %v", err)
	}
}

func (s *server) ListProperties(ctx context.Context, req *propertyv1.ListPropertiesRequest) (*propertyv1.ListPropertiesResponse, error) {
	properties, err := s.repo.list(ctx, req)
	if err != nil {
		return nil, toStatusErr(err)
	}
	return &propertyv1.ListPropertiesResponse{Properties: properties}, nil
}

func (s *server) GetProperty(ctx context.Context, req *propertyv1.GetPropertyRequest) (*propertyv1.GetPropertyResponse, error) {
	if req.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "id is required")
	}
	p, err := s.repo.get(ctx, req.GetId())
	if err != nil {
		return nil, toStatusErr(err)
	}
	return &propertyv1.GetPropertyResponse{Property: p}, nil
}

func (s *server) CreateProperty(ctx context.Context, req *propertyv1.CreatePropertyRequest) (*propertyv1.CreatePropertyResponse, error) {
	if req.GetName() == "" || req.GetAddress() == "" {
		return nil, status.Error(codes.InvalidArgument, "name and address are required")
	}
	p, err := s.repo.create(ctx, req)
	if err != nil {
		return nil, toStatusErr(err)
	}
	return &propertyv1.CreatePropertyResponse{Property: p}, nil
}

func (s *server) UpdateProperty(ctx context.Context, req *propertyv1.UpdatePropertyRequest) (*propertyv1.UpdatePropertyResponse, error) {
	if req.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "id is required")
	}
	p, err := s.repo.update(ctx, req)
	if err != nil {
		return nil, toStatusErr(err)
	}
	return &propertyv1.UpdatePropertyResponse{Property: p}, nil
}

func (s *server) DeleteProperty(ctx context.Context, req *propertyv1.DeletePropertyRequest) (*propertyv1.DeletePropertyResponse, error) {
	if req.GetId() == "" {
		return nil, status.Error(codes.InvalidArgument, "id is required")
	}
	if err := s.repo.delete(ctx, req.GetId()); err != nil {
		return nil, toStatusErr(err)
	}
	return &propertyv1.DeletePropertyResponse{}, nil
}
