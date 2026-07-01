package main

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	propertyv1 "github.com/naitokenji/quina/gen/go/property/v1"
	"github.com/naitokenji/quina/internal/statusconv"
)

// repository は properties テーブルへのアクセスを担う。
type repository struct {
	pool *pgxpool.Pool
}

func newRepository(pool *pgxpool.Pool) *repository {
	return &repository{pool: pool}
}

// propertyColumns は SELECT で共通利用するカラム一覧。like_count は likes との相関サブクエリで算出する。
const propertyColumns = `
	p.id, p.name, p.address, p.owner_name, p.phone_number, p.status,
	p.latitude, p.longitude,
	(SELECT count(*) FROM likes l WHERE l.property_id = p.id) AS like_count,
	p.created_at, p.updated_at
`

// scanProperty は1行を Property へマッピングする。
func scanProperty(row interface {
	Scan(dest ...any) error
}) (*propertyv1.Property, error) {
	var (
		p         propertyv1.Property
		status    string
		createdAt time.Time
		updatedAt time.Time
	)
	if err := row.Scan(
		&p.Id, &p.Name, &p.Address, &p.OwnerName, &p.PhoneNumber, &status,
		&p.Latitude, &p.Longitude, &p.LikeCount, &createdAt, &updatedAt,
	); err != nil {
		return nil, err
	}
	p.Status = statusconv.FromText(status)
	p.CreatedAt = createdAt.UTC().Format(time.RFC3339)
	p.UpdatedAt = updatedAt.UTC().Format(time.RFC3339)
	return &p, nil
}

func (r *repository) list(ctx context.Context, req *propertyv1.ListPropertiesRequest) ([]*propertyv1.Property, error) {
	var (
		conds []string
		args  []any
		i     = 1
	)

	if s := statusconv.ToText(req.GetStatus()); s != "" {
		conds = append(conds, fmt.Sprintf("p.status = $%d", i))
		args = append(args, s)
		i++
	}
	if b := req.GetBounds(); b != nil {
		conds = append(conds,
			fmt.Sprintf("p.latitude BETWEEN $%d AND $%d", i, i+1),
			fmt.Sprintf("p.longitude BETWEEN $%d AND $%d", i+2, i+3),
		)
		args = append(args, b.GetMinLatitude(), b.GetMaxLatitude(), b.GetMinLongitude(), b.GetMaxLongitude())
		i += 4
	}
	if kw := strings.TrimSpace(req.GetKeyword()); kw != "" {
		conds = append(conds, fmt.Sprintf("(p.name ILIKE $%d OR p.address ILIKE $%d)", i, i))
		args = append(args, "%"+kw+"%")
		i++
	}

	query := "SELECT " + propertyColumns + " FROM properties p"
	if len(conds) > 0 {
		query += " WHERE " + strings.Join(conds, " AND ")
	}
	query += " ORDER BY p.created_at DESC"

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []*propertyv1.Property
	for rows.Next() {
		p, err := scanProperty(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *repository) get(ctx context.Context, id string) (*propertyv1.Property, error) {
	query := "SELECT " + propertyColumns + " FROM properties p WHERE p.id = $1"
	return scanProperty(r.pool.QueryRow(ctx, query, id))
}

func (r *repository) create(ctx context.Context, req *propertyv1.CreatePropertyRequest) (*propertyv1.Property, error) {
	query := `
		INSERT INTO properties (name, address, owner_name, phone_number, status, latitude, longitude)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id`
	status := statusconv.ToText(req.GetStatus())
	if status == "" {
		status = "vacant"
	}
	var id string
	if err := r.pool.QueryRow(ctx, query,
		req.GetName(), req.GetAddress(), req.GetOwnerName(), req.GetPhoneNumber(),
		status, req.GetLatitude(), req.GetLongitude(),
	).Scan(&id); err != nil {
		return nil, err
	}
	return r.get(ctx, id)
}

func (r *repository) update(ctx context.Context, req *propertyv1.UpdatePropertyRequest) (*propertyv1.Property, error) {
	query := `
		UPDATE properties
		SET name = $2, address = $3, owner_name = $4, phone_number = $5,
		    status = $6, latitude = $7, longitude = $8, updated_at = now()
		WHERE id = $1`
	status := statusconv.ToText(req.GetStatus())
	if status == "" {
		status = "vacant"
	}
	tag, err := r.pool.Exec(ctx, query,
		req.GetId(), req.GetName(), req.GetAddress(), req.GetOwnerName(), req.GetPhoneNumber(),
		status, req.GetLatitude(), req.GetLongitude(),
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, errNotFound
	}
	return r.get(ctx, req.GetId())
}

func (r *repository) delete(ctx context.Context, id string) error {
	tag, err := r.pool.Exec(ctx, "DELETE FROM properties WHERE id = $1", id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}
