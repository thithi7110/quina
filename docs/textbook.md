# quina で学ぶ Go / gRPC / grpc-gateway / Buf / Pub/Sub 教科書

このドキュメントは、実際に動く quina のコードを教材にして、技術
（**Go / gRPC / grpc-gateway / Buf** と **Google Cloud Pub/Sub による非同期リアルタイム処理**）を
体系的にキャッチアップするための「教科書」です。

- 前提知識: Go の基本文法、HTTP/JSON、SQL、Docker の基本
- 読み方: 上から順に読むと、1 リクエストがどう流れるかを段階的に理解できます。各章末の
  「📂 該当コード」から実物を開いて照らし合わせてください。
- 全体像を掴んでから細部に入るのがおすすめです（1 章 → 各章 → 10 章のデータフローで復習）。

---

## 目次

1. [全体像 — なぜこの構成なのか](#1-全体像--なぜこの構成なのか)
2. [Protocol Buffers と Buf — スキーマ駆動開発](#2-protocol-buffers-と-buf--スキーマ駆動開発)
3. [gRPC の基礎 — サービスを Go で実装する](#3-grpc-の基礎--サービスをgoで実装する)
4. [grpc-gateway — HTTP/JSON を gRPC に橋渡しする](#4-grpc-gateway--httpjson-を-grpc-に橋渡しする)
5. [データベース層 — pgx とリポジトリパターン](#5-データベース層--pgx-とリポジトリパターン)
6. [Pub/Sub — 非同期・疎結合なイベント連携](#6-pubsub--非同期疎結合なイベント連携)
7. [SSE — サーバからブラウザへのリアルタイム配信](#7-sse--サーバからブラウザへのリアルタイム配信)
8. [フロントエンド連携](#8-フロントエンド連携)
9. [ローカル開発環境 — Docker Compose と Makefile](#9-ローカル開発環境--docker-compose-と-makefile)
10. [データフロー総まとめ](#10-データフロー総まとめ)
11. [本番構成 — Cloud Run + Vercel](#11-本番構成--cloud-run--vercel)
12. [用語集](#12-用語集)
13. [練習問題 — 手を動かして定着させる](#13-練習問題--手を動かして定着させる)

---

## 1. 全体像 — なぜこの構成なのか

quina は「賃貸物件管理アプリ」を題材にした**マイクロサービス構成**のアプリです。

```
                 ┌─────────────────────────────┐
                 │        Next.js (フロント)     │
                 │  物件一覧 / 地図 / 管理画面     │
                 └───────┬───────────────┬──────┘
            HTTP/JSON     │               │  SSE（イベント受信）
                          ▼               ▼
                 ┌──────────────┐   ┌──────────────────┐
                 │ grpc-gateway │   │ realtime-service │
                 └──────┬───────┘   └───────▲──────────┘
                   gRPC │                    │ subscribe
            ┌───────────┴─────────┐          │
            ▼                     ▼          │
   ┌──────────────────┐  ┌──────────────┐    │
   │ property-service │  │ like-service │    │
   │   物件CRUD        │  │   いいね      │    │
   └────────┬─────────┘  └──────┬───────┘    │
            │ SQL               │ SQL         │
            ▼                   ▼  publish    │
        ┌───────────────────────┐  │          │
        │      PostgreSQL        │  ▼          │
        └───────────────────────┘ Cloud Pub/Sub
                                  topics: like-events / view-events
```

### 登場人物

| コンポーネント   | 役割                                            | 技術                                 |
| ---------------- | ----------------------------------------------- | ------------------------------------ |
| frontend         | 画面。HTTP/JSON で叩き、SSE でリアルタイム受信  | Next.js + TS                         |
| gateway          | HTTP/JSON を gRPC に変換して各サービスへ中継    | grpc-gateway                         |
| property-service | 物件の CRUD                                     | Go + gRPC + PostgreSQL               |
| like-service     | いいねのトグル、いいね変化を Pub/Sub に publish | Go + gRPC + PostgreSQL + Pub/Sub     |
| realtime-service | Pub/Sub を subscribe し、SSE でブラウザへ配信   | Go + Pub/Sub + SSE                   |
| PostgreSQL       | 永続化                                          | Docker（本番は Cloud SQL）           |
| Pub/Sub          | サービス間の非同期メッセージング                | エミュレータ（本番は Cloud Pub/Sub） |

### なぜマイクロサービスなのか（学習上のポイント）

現実には「1 つのアプリを機能ごとに分割して、独立にデプロイ・スケールできる」ことが目的です。
quina では **同期処理（CRUD）は gRPC**、**非同期処理（リアルタイム）は Pub/Sub** という
2 種類のサービス間通信を体験するのが狙いです。

> ⚠️ 学習用の割り切り: 本来はサービスごとに DB を分けますが、quina は property/like で
> 単一の PostgreSQL を共有しています（[architecture.md](architecture.md) 参照）。

### 2 つの「通信」を区別する

これが最重要の概念です。

- **同期（リクエスト/レスポンス）**: フロント → gateway → gRPC サービス。
  「物件一覧をください」→「はいどうぞ」。呼んだら答えが返るまで待つ。
- **非同期（イベント駆動）**: like-service が「いいねが変化した」というイベントを
  Pub/Sub に**投げっぱなし**にする。誰が受け取るかは know しない。realtime-service が
  勝手に subscribe して、SSE でブラウザに届ける。

この分離のおかげで、like-service は「リアルタイム配信の存在」を知らずに済み、疎結合になります。

📂 該当コード: [README.md](../README.md), [docs/architecture.md](architecture.md)

---

## 2. Protocol Buffers と Buf — スキーマ駆動開発

### Protocol Buffers（protobuf）とは

**「API の型と手続きを言語中立で定義するスキーマ言語」**です。`.proto` ファイルに
「どんなメッセージ（データ構造）」「どんな RPC（手続き）」があるかを書くと、
そこから各言語のコードを**自動生成**できます。

gRPC は通信の中身（ペイロード）を protobuf の**バイナリ**でやり取りします。JSON より
小さく・速く・型安全です。

### quina の proto を読む

物件サービスの定義を見てみましょう。

```proto
// proto/property/v1/property.proto
syntax = "proto3";
package property.v1;

import "google/api/annotations.proto";

enum PropertyStatus {
  PROPERTY_STATUS_UNSPECIFIED = 0;  // enum の 0 は必ず UNSPECIFIED にする慣習
  PROPERTY_STATUS_VACANT = 1;       // 空き
  PROPERTY_STATUS_ACTIVE = 2;       // 契約中
  PROPERTY_STATUS_COMPLETED = 3;    // 契約完了
}

message Property {
  string id = 1;          // 各フィールドの「= 1」は「フィールド番号」。名前ではなくこの番号で
  string name = 2;        // バイナリにエンコードされる。番号は後方互換のため再利用しない。
  PropertyStatus status = 6;
  int64 like_count = 9;
  // ...
}

service PropertyService {
  rpc ListProperties(ListPropertiesRequest) returns (ListPropertiesResponse) {
    option (google.api.http) = {get: "/v1/properties"};   // ← grpc-gateway 用（4章）
  }
  rpc CreateProperty(CreatePropertyRequest) returns (CreatePropertyResponse) {
    option (google.api.http) = {post: "/v1/properties" body: "*"};
  }
  // ...
}
```

覚えるべき要素:

- **message**: データ構造。フィールドには**フィールド番号**を振る（ワイヤ上の識別子）。
- **enum**: 列挙型。`0` は `UNSPECIFIED` にするのが定石（未設定と区別するため）。
- **service / rpc**: サービスと、その中の手続き。`rpc 名前(引数) returns (戻り値)`。
- **option (google.api.http)**: この RPC を「どの HTTP パス/メソッドに対応させるか」を宣言。
  grpc-gateway がこれを読んで HTTP ルーティングを生成します（4 章）。

### Buf とは

`.proto` からコード生成する昔ながらの方法は `protoc`（コンパイラ）+ 大量のプラグイン設定で
面倒でした。**Buf** はそれをモダンにした CLI です。

- **依存管理**: `buf.build` のスキーマレジストリ（BSR）から `googleapis` などを取得
- **lint / breaking 検出**: スキーマの品質・互換性チェック
- **コード生成**: `buf generate` 一発。プラグインをリモート実行できる（ローカルに protoc 不要）

quina の設定は 2 ファイル。

```yaml
# proto/buf.yaml — モジュール定義・依存・lint
version: v2
deps:
  - buf.build/googleapis/googleapis # google.api.http のため
lint:
  use: [STANDARD]
```

```yaml
# proto/buf.gen.yaml — コード生成の設定
version: v2
managed:
  enabled: true # go_package などを一括管理（managed mode）
  disable:
    - module: buf.build/googleapis/googleapis # googleapis は本家の import を尊重
  override:
    - file_option: go_package_prefix
      value: github.com/naitokenji/quina/gen/go # 生成物の import パス接頭辞
plugins:
  - remote: buf.build/protocolbuffers/go # message → .pb.go
    out: ../gen/go
    opt: paths=source_relative
  - remote: buf.build/grpc/go # service → _grpc.pb.go（gRPCサーバ/クライアント）
    out: ../gen/go
  - remote: buf.build/grpc-ecosystem/gateway # → .pb.gw.go（HTTP→gRPC 変換）
    out: ../gen/go
```

### 生成されるコード

`make proto`（= `buf generate`）を実行すると、`gen/go/` に 3 種類のファイルが出ます。

| ファイル       | 生成プラグイン         | 中身                                                      |
| -------------- | ---------------------- | --------------------------------------------------------- |
| `*.pb.go`      | protocolbuffers/go     | message 構造体・enum・getter（`GetName()` など）          |
| `*_grpc.pb.go` | grpc/go                | サーバ interface（`PropertyServiceServer`）とクライアント |
| `*.pb.gw.go`   | grpc-ecosystem/gateway | HTTP パス → gRPC 呼び出しの変換                           |

**この生成物はコミット対象**です（CI では「再生成して差分が無いこと」を検査します）。

### 実際にやってみる

```bash
make proto        # buf dep update && buf generate
make proto-lint   # buf lint
```

proto を変更したら必ず `make proto` → `make build` の順で確認します。

📂 該当コード: [proto/property/v1/property.proto](../proto/property/v1/property.proto),
[proto/buf.yaml](../proto/buf.yaml), [proto/buf.gen.yaml](../proto/buf.gen.yaml)

---

## 3. gRPC の基礎 — サービスを Go で実装する

### gRPC とは

**HTTP/2 上で protobuf をやり取りする RPC フレームワーク**です。「関数を呼ぶ感覚で
別サービスのメソッドを呼べる」のが特徴。4 種類の通信があります。

| 種類             | 説明                                                  | quina での例                   |
| ---------------- | ----------------------------------------------------- | ------------------------------ |
| Unary            | 1 リクエスト →1 レスポンス                            | `ListProperties`, `ToggleLike` |
| Server streaming | 1 リクエスト → 複数レスポンス（サーバから流し続ける） | `SubscribeProperty`            |
| Client streaming | 複数リクエスト →1 レスポンス                          | （未使用）                     |
| Bidirectional    | 双方向ストリーム                                      | （未使用）                     |

### サーバの実装パターン

生成された `PropertyServiceServer` interface を満たす構造体を書きます。

```go
// services/property-service/server.go
type server struct {
    propertyv1.UnimplementedPropertyServiceServer  // ① 前方互換のため必ず埋め込む
    repo *repository
}

// ② interface のメソッドを実装する（引数・戻り値は生成された型）
func (s *server) ListProperties(ctx context.Context, req *propertyv1.ListPropertiesRequest,
) (*propertyv1.ListPropertiesResponse, error) {
    properties, err := s.repo.list(ctx, req)
    if err != nil {
        return nil, toStatusErr(err)   // ③ エラーは gRPC ステータスに変換
    }
    return &propertyv1.ListPropertiesResponse{Properties: properties}, nil
}
```

ポイント:

1. **`UnimplementedXxxServer` を埋め込む**。proto に後で RPC を足しても、実装漏れで
   コンパイルエラーにならず「未実装」を返す。前方互換の定石。
2. メソッドのシグネチャは**生成コードが決める**。`ctx`・リクエスト型・レスポンス型・error。
3. **エラーは `google.golang.org/grpc/status` で表現**する。ただの error ではなく、
   `codes.NotFound` / `codes.InvalidArgument` などのコードを付ける:

```go
// エラーの変換例
func toStatusErr(err error) error {
    switch {
    case errors.Is(err, errNotFound), errors.Is(err, pgx.ErrNoRows):
        return status.Error(codes.NotFound, "property not found")
    default:
        return status.Errorf(codes.Internal, "internal error: %v", err)
    }
}
```

### サーバの起動

```go
// services/property-service/main.go（要点）
lis, _ := net.Listen("tcp", ":"+port)
grpcServer := grpc.NewServer()
propertyv1.RegisterPropertyServiceServer(grpcServer, newServer(repo)) // ①登録

healthpb.RegisterHealthServer(grpcServer, healthServer) // ②ヘルスチェック
reflection.Register(grpcServer)                          // ③リフレクション
grpcServer.Serve(lis)                                    // ④待受開始
```

- **① Register**: 生成関数で自分の実装を gRPC サーバに登録。
- **② Health**: Cloud Run やロードバランサが「生きているか」を確認するための標準サービス。
- **③ Reflection**: `grpcurl` などのツールが「このサーバにどんな RPC がある？」を
  問い合わせられるようにする。デバッグに便利。

### gRPC を手で叩いてみる

reflection を有効にしているので、`grpcurl` で直接叩けます。

```bash
grpcurl -plaintext localhost:8081 list                           # サービス一覧
grpcurl -plaintext localhost:8081 property.v1.PropertyService/ListProperties
```

📂 該当コード: [services/property-service/main.go](../services/property-service/main.go),
[services/property-service/server.go](../services/property-service/server.go)

---

## 4. grpc-gateway — HTTP/JSON を gRPC に橋渡しする

### なぜ必要か

ブラウザ（fetch / axios）は gRPC を直接は喋れません（HTTP/2 のフレーム制御や
protobuf バイナリを扱えない）。そこで **grpc-gateway** が
「HTTP/JSON を受けて → gRPC に翻訳して各サービスへ中継 → 返ってきた protobuf を JSON に戻す」
リバースプロキシとして働きます。

```
ブラウザ  --HTTP/JSON-->  gateway  --gRPC-->  property-service
         <--JSON--------          <--protobuf--
```

ルーティングは 2 章の `option (google.api.http)` から自動生成された `*.pb.gw.go` が担います。
つまり **proto に HTTP パスを書けば、それがそのままエンドポイントになる**。

### gateway の実装

```go
// gateway/main.go（要点）
mux := runtime.NewServeMux()
dialOpts := []grpc.DialOption{grpc.WithTransportCredentials(insecure.NewCredentials())}

// 2つのサービスを1つのHTTPエンドポイントに集約
propertyv1.RegisterPropertyServiceHandlerFromEndpoint(ctx, mux, propertyAddr, dialOpts)
likev1.RegisterLikeServiceHandlerFromEndpoint(ctx, mux, likeAddr, dialOpts)

http.ListenAndServe(":"+port, withCORS(mux))  // CORSを被せて公開
```

- `runtime.NewServeMux()` が HTTP ルータ。
- `RegisterXxxServiceHandlerFromEndpoint` が「このパス群が来たら、この gRPC アドレスへ中継」を登録。
- **CORS**: ブラウザ（別オリジンの Vercel / localhost:3110）から叩けるようヘッダを付ける。

### JSON マッピングの「ハマりどころ」

grpc-gateway は protobuf ⇄ JSON を **protojson** の規則で変換します。ここに罠が 3 つ。

1. **フィールド名は camelCase**: `owner_name` → `ownerName`、`like_count` → `likeCount`。
2. **`int64` は JSON では文字列**: `like_count: 9`（int64）は `"likeCount": "1"` と
   **文字列**で返る（JS の数値精度対策）。フロントで `Number()` 変換が必要。
3. **enum は文字列**: `status` は `"PROPERTY_STATUS_VACANT"` という名前で返る。

quina のフロントはこれらを 1 か所（api.ts）で吸収しています:

```ts
// frontend/src/lib/api.ts（要点）
function normalizeProperty(raw: any): Property {
  return {
    ownerName: raw.ownerName ?? "",
    status: enumToStatus(raw.status), // "PROPERTY_STATUS_VACANT" → "vacant"
    likeCount: Number(raw.likeCount ?? 0), // 文字列 → 数値
    // ...
  };
}
```

### 動作確認

```bash
curl http://localhost:8080/v1/properties                       # GET（ListProperties）
curl "http://localhost:8080/v1/properties?status=PROPERTY_STATUS_VACANT"  # クエリで絞り込み
curl -X POST http://localhost:8080/v1/properties -H 'Content-Type: application/json' \
  -d '{"name":"テスト","address":"東京都","status":"PROPERTY_STATUS_VACANT","latitude":35.6,"longitude":139.7}'
```

ネストしたメッセージ（`Bounds`）はクエリのドット記法 `bounds.minLatitude=...` で渡せます
（地図ドラッグ絞り込みで使用）。

📂 該当コード: [gateway/main.go](../gateway/main.go), [frontend/src/lib/api.ts](../frontend/src/lib/api.ts)

---

## 5. データベース層 — pgx とリポジトリパターン

### pgx / pgxpool

Go の PostgreSQL ドライバは **pgx** がデファクトです。quina は接続プール `pgxpool` を使います。
起動直後は DB がまだ準備中のことがあるので、リトライ付きで接続します。

```go
// internal/db/db.go（要点）
for attempt := 1; attempt <= 15; attempt++ {
    pool, err = pgxpool.NewWithConfig(ctx, cfg)
    if err == nil {
        if err = pool.Ping(ctx); err == nil { return pool, nil }
        pool.Close()
    }
    time.Sleep(2 * time.Second)   // DBコンテナの起動待ち
}
```

### リポジトリパターン

「SQL を書く層」を `repository` に隔離し、gRPC のサーバ実装（ビジネスロジック）から
分離します。テスト・見通しのために有効な定番構成です。

```go
// services/property-service/repository.go（要点）
type repository struct { pool *pgxpool.Pool }

func (r *repository) get(ctx context.Context, id string) (*propertyv1.Property, error) {
    query := "SELECT " + propertyColumns + " FROM properties p WHERE p.id = $1"
    return scanProperty(r.pool.QueryRow(ctx, query, id))
}
```

### 注目 1: like_count を相関サブクエリで出す

物件の「いいね数」は `likes` テーブルを数えて算出します。property-service は
`likes` を**読むだけ**（書くのは like-service）。

```sql
SELECT p.id, p.name, ...,
  (SELECT count(*) FROM likes l WHERE l.property_id = p.id) AS like_count
FROM properties p
```

### 注目 2: トグルはトランザクションで

いいねの ON/OFF は「存在すれば削除、なければ挿入 → 最新数を数える」を**トランザクション**で
まとめて、途中でズレないようにします。

```go
// services/like-service/repository.go（要点）
tx, _ := r.pool.Begin(ctx)
defer tx.Rollback(ctx)          // commit 済みなら no-op

// exists を見て INSERT or DELETE
// その後 SELECT count(*) で最新数を取得
tx.Commit(ctx)
```

### 動的な WHERE 句

一覧の絞り込み（状況・キーワード・地図範囲）は、条件を配列で組み立てて
プレースホルダ `$1, $2, ...` を振ります。**文字列連結で SQL インジェクションしない**のが鉄則。

```go
if s := statusconv.ToText(req.GetStatus()); s != "" {
    conds = append(conds, fmt.Sprintf("p.status = $%d", i))
    args = append(args, s); i++
}
// ... keyword は ILIKE、bounds は BETWEEN
```

📂 該当コード: [internal/db/db.go](../internal/db/db.go),
[services/property-service/repository.go](../services/property-service/repository.go),
[services/like-service/repository.go](../services/like-service/repository.go),
[db/init/001_schema.sql](../db/init/001_schema.sql)

---

## 6. Pub/Sub — 非同期・疎結合なイベント連携

ここが「非同期リアルタイム処理」の心臓部です。

### Pub/Sub の考え方

**Publisher（発行者）が Topic にメッセージを投げ、Subscriber（購読者）が
Subscription 経由で受け取る**メッセージングです。発行者は「誰が受け取るか」を知りません。

```
                 ┌────────── Topic: like-events ──────────┐
 like-service ──▶│ (メッセージが溜まる)                     │──▶ Subscription ──▶ realtime-service
   (publish)     └────────────────────────────────────────┘        (subscribe / Receive)
```

用語:

- **Topic**: メッセージの宛先チャンネル（`like-events`, `view-events`）。
- **Subscription**: Topic に紐づく受信キュー。**同じ Subscription を複数プロセスで共有すると
  メッセージは負荷分散**される（1 通は 1 プロセスだけが受信）。
- **Publish / Ack**: 発行と、受信確認。Ack しないと再配信される（at-least-once）。

### なぜ使うのか

- **疎結合**: like-service はリアルタイム配信の存在を知らずに「いいねが変わった」とだけ叫ぶ。
- **スケール/耐障害**: 受信側が落ちてもメッセージは Topic に残る。受信側を増やせる。
- **拡張性**: 後から「いいねを分析するサービス」を足したいとき、同じ Topic を
  別 Subscription で購読すればよい（既存コードに手を入れない）。

### publish 側（like-service）

いいねを DB に確定した後、最新いいね数をイベントとして投げます。

```go
// services/like-service/server.go（要点）
func (s *server) publishLikeEvent(ctx context.Context, propertyID string, count int64) {
    payload, _ := json.Marshal(events.LikeEvent{
        PropertyID: propertyID, LikeCount: count,
        OccurredAt: time.Now().UTC().Format(time.RFC3339),
    })
    result := s.likesTopic.Publish(ctx, &pubsub.Message{Data: payload})
    if _, err := result.Get(ctx); err != nil {   // publish 失敗はログのみ（いいね自体は確定済み）
        log.Printf("publish like event: %v", err)
    }
}
```

イベントのペイロード型は publish/subscribe の**両サービスで共有**します。

```go
// internal/events/events.go
type LikeEvent struct {
    PropertyID string `json:"property_id"`
    LikeCount  int64  `json:"like_count"`
    OccurredAt string `json:"occurred_at"`
}
```

### subscribe 側（realtime-service）

`sub.Receive` はブロッキングでメッセージを受け続けるので、goroutine で回します。

```go
// services/realtime-service/main.go（要点）
go func() {
    sub.Receive(ctx, func(_ context.Context, msg *pubsub.Message) {
        msg.Ack()                                    // まず確認応答
        var ev events.LikeEvent
        json.Unmarshal(msg.Data, &ev)
        srv.applyLikeEvent(ev)                        // → SSE 購読者へ配信（7章）
    })
}()
```

### ファンアウトのための「インスタンス固有 Subscription」

realtime-service が複数インスタンスに増えたとき、**全インスタンスが全メッセージを
受け取る必要**があります（各インスタンスが別々のブラウザ接続を持っているから）。
同じ Subscription を共有すると負荷分散されて片方しか届きません。

そこで quina は起動ごとに**ランダムなインスタンス ID でユニークな Subscription を作ります**。

```go
subID := "realtime-like-" + instanceID  // instanceID = ランダム hex
```

これで「1 メッセージ → 全インスタンス」のファンアウトになります。

> ⚠️ 学習用の割り切り: この方式だとローカルで再起動を繰り返すと未使用 Subscription が
> 溜まります。本番では適切なライフサイクル管理が必要（[architecture.md](architecture.md)）。

### エミュレータ

ローカルでは本物の Cloud Pub/Sub の代わりに**エミュレータ**を使います
（docker-compose の `pubsub` サービス）。Go の SDK は環境変数
`PUBSUB_EMULATOR_HOST` があると自動でエミュレータに接続するので、コードは本番と同じです。

```yaml
environment:
  PUBSUB_PROJECT_ID: quina-local
  PUBSUB_EMULATOR_HOST: pubsub:8085
```

Topic は存在しなければ起動時に作成します（`EnsureTopic`）。複数サービスが同じ Topic を
同時作成する競合は `AlreadyExists` を握りつぶして吸収しています。

📂 該当コード: [services/like-service/server.go](../services/like-service/server.go),
[services/realtime-service/main.go](../services/realtime-service/main.go),
[internal/pubsubutil/pubsubutil.go](../internal/pubsubutil/pubsubutil.go),
[internal/events/events.go](../internal/events/events.go)

---

## 7. SSE — サーバからブラウザへのリアルタイム配信

### SSE（Server-Sent Events）とは

**サーバ → ブラウザの一方向ストリーミング**を、ただの HTTP で実現する仕組みです。
`Content-Type: text/event-stream` で接続を開いたままにし、`data: ...\n\n` を書き続けます。
ブラウザ側は標準の `EventSource` で受けます。

|              | SSE                           | WebSocket      |
| ------------ | ----------------------------- | -------------- |
| 方向         | サーバ → クライアントの一方向 | 双方向         |
| プロトコル   | 素の HTTP                     | 専用の Upgrade |
| 実装の手軽さ | 簡単（今回の用途に十分）      | やや重い       |

quina は「サーバからの通知（いいね数・閲覧者数）」だけなので SSE で十分です。

### 2 種類の購読エンドポイント

realtime-service は 2 つの SSE エンドポイントを持ちます。

| エンドポイント                   | 用途                                               | 閲覧者数への影響      |
| -------------------------------- | -------------------------------------------------- | --------------------- |
| `GET /v1/properties/{id}/events` | **1 物件の詳細**を購読（いいね数＋閲覧者数）       | 接続で +1 / 切断で -1 |
| `GET /v1/like-events`            | **全物件のいいね**をまとめて購読（一覧・管理画面） | 影響なし              |

「一覧を開いただけで閲覧者数が増える」のを避けるため、一覧用は別ストリームに分けています
（これが直近で追加した機能）。

### hub パターン（インメモリの配信管理）

realtime-service は「どのブラウザ接続が、どの物件を見ているか」をインメモリの `hub` で管理します。

```go
// services/realtime-service/hub.go（要点）
type hub struct {
    mu         sync.RWMutex
    clients    map[string]map[*client]struct{} // propertyID -> 詳細購読者
    global     map[*client]struct{}            // 全いいね購読者（一覧）
    viewCounts map[string]int64                // propertyID -> 閲覧者数
}
```

Pub/Sub でいいねイベントを受け取ったら、その物件の購読者と全体購読者の両方へ配信します。

```go
// services/realtime-service/server.go（要点）
func (s *rtServer) applyLikeEvent(ev events.LikeEvent) {
    payload, _ := marshalEvent(&realtimev1.PropertyEvent{
        Type: realtimev1.EventType_EVENT_TYPE_LIKE,
        PropertyId: ev.PropertyID, LikeCount: ev.LikeCount,
    })
    s.hub.broadcast(ev.PropertyID, payload)  // 詳細を見ている人へ
    s.hub.broadcastGlobal(payload)           // 一覧を見ている人へ
}
```

### 閲覧者数は view-events で全インスタンス集計

閲覧者数は「今その物件の SSE に何本つながっているか」。複数インスタンスに散らばるので、
**接続/切断のたびに `view-events` に +1/-1 を publish** し、全インスタンスが購読して合算します。
これも Pub/Sub の応用例です。

```
ブラウザがSSE接続 → realtime が view-events に +1 publish
   → 全 realtime インスタンスが受信して viewCounts を更新
   → 各インスタンスが自分のSSE購読者へ最新の閲覧者数を配信
```

### SSE の書き出し

```go
// services/realtime-service/server.go（要点）
func writeSSE(w http.ResponseWriter, flusher http.Flusher, payload []byte) {
    fmt.Fprintf(w, "data: %s\n\n", payload)  // SSE のフォーマット
    flusher.Flush()                          // すぐ送る
}
```

15 秒ごとにコメント行 `: keep-alive\n\n` を送って接続を維持します。

📂 該当コード: [services/realtime-service/hub.go](../services/realtime-service/hub.go),
[services/realtime-service/server.go](../services/realtime-service/server.go),
[services/realtime-service/main.go](../services/realtime-service/main.go)

---

## 8. フロントエンド連携

### 構成

- **Next.js（Pages Router）+ TypeScript + styled-components**。
- 地図は **Leaflet + react-leaflet**（OpenStreetMap タイル）。SSR できないので
  `dynamic(() => import(...), { ssr: false })` でクライアント専用読み込み。

### API クライアント

4 章で触れたとおり、gateway の JSON を 1 か所で正規化してから使います
（[api.ts](../frontend/src/lib/api.ts)）。

### SSE の受信

`EventSource` で購読し、`type` で分岐します。

```ts
// frontend/src/lib/realtime.ts（要点）
const source = new EventSource(`${REALTIME_URL}/v1/properties/${id}/events`);
source.onmessage = (e) => {
  const ev = JSON.parse(e.data);
  if (ev.type === "EVENT_TYPE_LIKE") handlers.onLike(Number(ev.likeCount));
  if (ev.type === "EVENT_TYPE_VIEW_COUNT")
    handlers.onViewCount(Number(ev.viewCount));
};
return () => source.close(); // アンマウント時に切断（= 閲覧者数 -1）
```

- **物件詳細（地図ポップアップ）** は `subscribeProperty` で 1 物件を購読。
- **一覧・管理画面** は `subscribeLikeEvents` で全いいねを購読し、該当カードの数値を更新。

### ジオコーディング（住所 → 座標）

物件の地図位置は緯度・経度で決まります。手入力は大変なので、住所から座標を引く
**国土地理院（GSI）の住所検索 API**（無料・キー不要・番地対応）を使っています。

```ts
// frontend/src/lib/geocode.ts（要点）
const url =
  "https://msearch.gsi.go.jp/address-search/AddressSearch?" +
  new URLSearchParams({ q: address });
const data = await(await fetch(url)).json();
const [lng, lat] = data[0].geometry.coordinates; // GSI は [経度, 緯度] 順
```

📂 該当コード: [frontend/src/lib/](../frontend/src/lib/), [frontend/src/pages/](../frontend/src/pages/),
[frontend/src/components/](../frontend/src/components/)

---

## 9. ローカル開発環境 — Docker Compose と Makefile

### Docker Compose

`docker-compose.yml` が全部品（postgres / pubsub / 各サービス / gateway / frontend）を
1 コマンドで立ち上げます。Go サービスは共通の [build/Dockerfile](../build/Dockerfile) を
`CMD_PATH` 引数で切り替えてビルドします（マルチステージ + distroless で小さいイメージ）。

```yaml
build:
  dockerfile: build/Dockerfile
  args:
    CMD_PATH: ./services/property-service # ← ここだけ差し替え
```

`depends_on` の `condition: service_healthy` で「DB/Pub-Sub が healthy になってから」
依存サービスを起動します。

### ポート一覧

| サービス            | ホスト側ポート                              |
| ------------------- | ------------------------------------------- |
| frontend            | 3110                                        |
| gateway             | 8080                                        |
| property-service    | 8081                                        |
| like-service        | 8082                                        |
| realtime-service    | 8083                                        |
| pubsub エミュレータ | 8085                                        |
| postgres            | **15432**（他プロジェクトと衝突回避のため） |

### Makefile

```bash
make help     # タスク一覧
make proto    # コード生成
make build    # 全Goビルド
make test     # Goテスト
make dev      # バックエンド一式を起動（compose）
make fe-dev   # フロントをホストで起動
make down     # 停止
make clean    # ボリュームごと削除（DBデータも消える）
```

📂 該当コード: [docker-compose.yml](../docker-compose.yml), [Makefile](../Makefile),
[build/Dockerfile](../build/Dockerfile), 手順は [docs/local-setup.md](local-setup.md)

---

## 10. データフロー総まとめ

ここまでの知識を、3 つの代表シナリオで「1 本の線」に繋げます。

### A. 物件一覧を表示する（同期）

```
ブラウザ
  └─GET /v1/properties──▶ gateway
                          └─gRPC ListProperties──▶ property-service
                                                    └─SELECT──▶ PostgreSQL
                          ◀─protobuf────────────────┘
  ◀─JSON（camelCase/enum文字列/int64は文字列）─┘
  → api.ts が正規化 → 地図ピン＆カードを描画
```

### B. いいねが全画面にリアルタイム反映される（同期＋非同期）

```
① ユーザーAが「いいね」
   ブラウザ ─POST .../likes/toggle─▶ gateway ─gRPC─▶ like-service
                                                       └─INSERT/DELETE（tx）─▶ PostgreSQL
② like-service が like-events に publish ──▶ Cloud Pub/Sub
③ realtime-service が subscribe で受信
④ realtime-service が SSE で配信
     - その物件を見ている人（詳細ポップアップ）
     - 一覧/管理画面を見ている人（/v1/like-events）
⑤ 各ブラウザの EventSource が受信 → いいね数を書き換え（ユーザーBの画面も即更新）
```

### C. 閲覧者数がリアルタイムに増減する（非同期）

```
ブラウザが物件詳細を開く → SSE 接続
  → realtime が view-events に +1 publish
  → 全 realtime インスタンスが受信 → 閲覧者数を再計算
  → その物件の購読者へ SSE で配信
タブを閉じる → SSE 切断 → view-events に -1 → 同様に反映
```

**同期（gRPC）と非同期（Pub/Sub）の役割分担**が腑に落ちれば、この教科書の目的は達成です。

---

## 11. 本番構成 — Cloud Run + Vercel

ローカルの各部品は、本番では以下に対応します。

| ローカル                      | 本番                                                        |
| ----------------------------- | ----------------------------------------------------------- |
| docker-compose の Go サービス | **Cloud Run**（コンテナを叩かれた分だけ起動、自動スケール） |
| PostgreSQL コンテナ           | **Cloud SQL (PostgreSQL)**                                  |
| Pub/Sub エミュレータ          | **Cloud Pub/Sub**（本物）                                   |
| frontend コンテナ             | **Vercel**                                                  |

要点:

- Cloud Run は `$PORT` を尊重してリッスンする必要がある → 各サービスは `PORT` 環境変数対応済み。
- realtime-service は SSE の長時間接続のため、**タイムアウトを延ばし `min-instances >= 1`** に。
- gateway → property/like の gRPC は本番では TLS + 認証にすべき（現状の `insecure` はローカル用）。

詳細な `gcloud` コマンドは [docs/deploy.md](deploy.md) にあります。CI（[.github/workflows/ci.yml](../.github/workflows/ci.yml)）は
proto lint・生成差分チェック・Go build/vet/test・frontend build を回します。

---

## 12. 用語集

| 用語                      | 意味                                                                 |
| ------------------------- | -------------------------------------------------------------------- |
| protobuf                  | スキーマ言語＆バイナリ形式。gRPC のペイロード                        |
| Buf                       | protobuf のモダンなツールチェーン（lint / 依存 / 生成）              |
| gRPC                      | HTTP/2 上の RPC フレームワーク                                       |
| Unary / Streaming         | 1 往復 / サーバから流し続ける通信                                    |
| grpc-gateway              | HTTP/JSON ⇄ gRPC の変換プロキシ                                      |
| protojson                 | protobuf ⇄ JSON の変換規則（camelCase・int64 は文字列・enum は名前） |
| Topic / Subscription      | Pub/Sub の宛先チャンネル / 受信キュー                                |
| Publish / Subscribe / Ack | 発行 / 購読 / 受信確認                                               |
| ファンアウト              | 1 メッセージを複数の受信者へ配る（インスタンス固有 Sub で実現）      |
| SSE                       | サーバ → ブラウザの一方向 HTTP ストリーミング                        |
| pgx / pgxpool             | Go の PostgreSQL ドライバ / 接続プール                               |
| リポジトリパターン        | SQL アクセスを 1 層に隔離する設計                                    |
| managed mode (Buf)        | 生成コードの go_package などを一括管理する機能                       |

---

## 13. 練習問題 — 手を動かして定着させる

理解を確認するための課題です。上から順に難易度が上がります。

### 初級（既存コードを読む）

1. `ToggleLike` を叩いてから `ListProperties` を叩き、`likeCount` が増えることを確認せよ。
   （[docs/local-setup.md](local-setup.md) の curl 例を使う）
2. `property.proto` に新しいフィールド `string memo = 12;` を足し、`make proto` → `make build`
   まで通せ。生成物のどこが変わったか diff を見よ。
3. `grpcurl` で property-service の RPC 一覧を表示し、`GetProperty` を直接呼べ。

### 中級（機能を足す）

4. **物件に「お気に入り」フラグを足す**: proto → property-service → gateway → フロントの順に
   一気通貫で 1 項目を追加してみる（スキーマ駆動の流れを体感する）。
5. **新しいイベント種別**: 物件が `completed` になったら `status-events` トピックに publish し、
   realtime-service で受けて一覧にトースト表示する。Pub/Sub の拡張を体験する。
6. property-service に**ユニットテスト**を追加する（`repository` をモック、または
   [statusconv_test.go](../internal/statusconv/statusconv_test.go) を参考に）。

### 上級（設計を考える）

7. 現状 property/like は**DB を共有**している。これを分離するとどんな課題（`like_count` の算出、
   結合できない等）が出るか、解決案（イベントで集計テーブルを更新する等）を設計せよ。
8. realtime-service を**2 インスタンス**に増やして、いいね・閲覧者数が両インスタンス経由でも
   正しく届くか検証せよ（届く理由を 6 章の「ファンアウト」で説明できるか確認する）。
   ヒント: `docker compose` の `realtime-service.ports`（固定の `8083:8083`）を外すか
   レンジ指定に変えないと、`--scale realtime-service=2` はポート衝突で失敗する。まず
   なぜ衝突するのかを考えてから対処すること。
9. gateway → 内部サービスの gRPC を、本番向けに **TLS + 認証トークン**にするには
   どこを変えるか（`gateway/main.go` の `dialOpts`）を調べて設計せよ。

---

## 次に読むもの

- アーキテクチャの詳細と割り切り: [docs/architecture.md](architecture.md)
- ローカル起動・動作確認: [docs/local-setup.md](local-setup.md)
- デプロイ: [docs/deploy.md](deploy.md)
- 公式ドキュメント: [Buf](https://buf.build/docs), [gRPC-Go](https://grpc.io/docs/languages/go/),
  [grpc-gateway](https://grpc-ecosystem.github.io/grpc-gateway/),
  [Cloud Pub/Sub](https://cloud.google.com/pubsub/docs)
