package main

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	likev1 "github.com/naitokenji/quina/gen/go/like/v1"
)

// repository は likes テーブルへのアクセスを担う。
type repository struct {
	pool *pgxpool.Pool
}

func newRepository(pool *pgxpool.Pool) *repository {
	return &repository{pool: pool}
}

// toggle はいいねをトグルし、(トグル後にいいね済みか, 物件の総いいね数) を返す。
func (r *repository) toggle(ctx context.Context, propertyID, userID string) (liked bool, count int64, err error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return false, 0, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck // commit 済みなら no-op

	var exists bool
	if err = tx.QueryRow(ctx,
		"SELECT EXISTS (SELECT 1 FROM likes WHERE property_id = $1 AND user_id = $2)",
		propertyID, userID,
	).Scan(&exists); err != nil {
		return false, 0, err
	}

	if exists {
		if _, err = tx.Exec(ctx,
			"DELETE FROM likes WHERE property_id = $1 AND user_id = $2", propertyID, userID,
		); err != nil {
			return false, 0, err
		}
		liked = false
	} else {
		if _, err = tx.Exec(ctx,
			"INSERT INTO likes (property_id, user_id) VALUES ($1, $2)", propertyID, userID,
		); err != nil {
			return false, 0, err
		}
		liked = true
	}

	if err = tx.QueryRow(ctx,
		"SELECT count(*) FROM likes WHERE property_id = $1", propertyID,
	).Scan(&count); err != nil {
		return false, 0, err
	}

	if err = tx.Commit(ctx); err != nil {
		return false, 0, err
	}
	return liked, count, nil
}

// listLikes は物件のいいね一覧と総数を返す。
func (r *repository) listLikes(ctx context.Context, propertyID string) ([]*likev1.Like, int64, error) {
	rows, err := r.pool.Query(ctx,
		"SELECT property_id, user_id, created_at FROM likes WHERE property_id = $1 ORDER BY created_at DESC",
		propertyID,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var likes []*likev1.Like
	for rows.Next() {
		var (
			l         likev1.Like
			createdAt time.Time
		)
		if err := rows.Scan(&l.PropertyId, &l.UserId, &createdAt); err != nil {
			return nil, 0, err
		}
		l.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		likes = append(likes, &l)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return likes, int64(len(likes)), nil
}
