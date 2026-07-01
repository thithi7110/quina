# ローカルセットアップ

## 必要なツール

| ツール | バージョン | 用途 |
|-------|-----------|------|
| Docker / Docker Compose | 最新 | 各サービス・PostgreSQL・Pub/Sub エミュレータの起動 |
| Go | 1.25+ | バックエンドのビルド・テスト（任意） |
| Node.js | 20+ | フロントエンドの起動 |
| Buf | 最新 | proto のコード生成（再生成する場合のみ） |

Buf のインストール:

```bash
brew install bufbuild/buf/buf
# もしくは: go install github.com/bufbuild/buf/cmd/buf@latest
```

## ポート一覧

| サービス | ポート | 説明 |
|---------|-------|------|
| frontend | 3110 | Next.js |
| gateway | 8080 | HTTP/JSON（grpc-gateway） |
| property-service | 8081 | gRPC |
| like-service | 8082 | gRPC |
| realtime-service | 8083 | SSE / HTTP |
| postgres | 5432 | PostgreSQL |
| pubsub エミュレータ | 8085 | Pub/Sub |

## 起動

### 1. バックエンド一式を起動

```bash
make dev          # = docker compose up --build
```

初回は PostgreSQL の初期化（`db/init/001_schema.sql`）でサンプル物件が3件投入されます。

### 2. フロントエンドを起動（ホスト）

```bash
make fe-dev       # cd frontend && npm install && npm run dev
```

ブラウザで http://localhost:3110 を開く。

- 物件をさがす: http://localhost:3110/
- 管理画面: http://localhost:3110/admin

### まとめて Docker で起動

フロントも Docker で起動する場合（`full` プロファイル）:

```bash
make dev-full     # = docker compose --profile full up --build
```

## 動作確認

### gateway（HTTP/JSON）

```bash
# 物件一覧
curl http://localhost:8080/v1/properties

# 状況で絞り込み
curl "http://localhost:8080/v1/properties?status=PROPERTY_STATUS_VACANT"

# 物件作成
curl -X POST http://localhost:8080/v1/properties \
  -H 'Content-Type: application/json' \
  -d '{"name":"テスト物件","address":"東京都","status":"PROPERTY_STATUS_VACANT","latitude":35.65,"longitude":139.7}'

# いいねトグル
curl -X POST http://localhost:8080/v1/properties/<ID>/likes/toggle \
  -H 'Content-Type: application/json' -d '{"userId":"u-test"}'
```

### realtime（SSE）

```bash
# 物件のイベントを購読（接続すると閲覧者数が +1 される）
curl -N http://localhost:8083/v1/properties/<ID>/events
```

別ターミナルで同じ物件にいいねを送ると、`EVENT_TYPE_LIKE` イベントが流れてきます。
複数ターミナルで購読すると `EVENT_TYPE_VIEW_COUNT` が増減します。

### gRPC を直接叩く（任意）

各サービスは gRPC reflection を有効化しているため `grpcurl` で確認できます。

```bash
grpcurl -plaintext localhost:8081 list
grpcurl -plaintext localhost:8081 property.v1.PropertyService/ListProperties
```

## proto を変更したとき

```bash
make proto        # buf dep update && buf generate
make build        # 生成コードを使ってビルド確認
```

生成物（`gen/go`）はコミット対象です。

## 停止・クリーンアップ

```bash
make down         # コンテナ停止・削除
make clean        # ボリューム（DBデータ）ごと削除
```

## トラブルシューティング

- **`make dev` 後に property/like がDB接続エラーで落ちる**: PostgreSQL の起動待ちで
  最大30秒リトライします。初回はイメージのpullに時間がかかるため少し待ってください。
- **realtime のいいねが反映されない**: like-service / realtime-service が同じ
  `PUBSUB_PROJECT_ID` と `PUBSUB_EMULATOR_HOST` を見ているか確認してください
  （`docker-compose.yml` で設定済み）。
- **地図が表示されない**: Leaflet の CSS は CDN から読み込みます。ネットワークを確認してください。
