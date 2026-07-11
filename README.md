# quina

賃貸物件管理 Web アプリ。**Go / gRPC / grpc-gateway / Buf** と **Google Cloud Pub/Sub による非同期リアルタイム処理** を学ぶための学習用プロジェクトです。

> 📖 **技術キャッチアップ用の教科書**: [docs/textbook.md](docs/textbook.md) — この構成で使う
> 技術（gRPC / Buf / grpc-gateway / Pub/Sub / SSE）を、実コードを教材に体系的に学べます。
> ![alt text](image.png)

## 機能

**管理者**

- 物件の CRUD（物件名・住所・持ち主・電話番号・状況）
- 地図上に物件を配置・表示
- 物件ごとのいいね数・いいねユーザー一覧の確認

**一般ユーザー**

- 物件一覧（状況での絞り込み・フリーワード検索・地図ドラッグでの範囲絞り込み）
- 物件閲覧者数のリアルタイム表示
- いいね（他ユーザーにリアルタイム反映）

物件の状況: `vacant`（空き） / `active`（契約中） / `completed`（契約完了）

## アーキテクチャ

```
Next.js (Vercel)
  │  HTTP/JSON            SSE（リアルタイム配信）
  ▼                         ▲
grpc-gateway (Cloud Run)    │
  │  gRPC                   │
  ├──▶ property-service     │
  └──▶ like-service         │
            │ publish        │ subscribe
            ▼                │
        Cloud Pub/Sub ───────┘
        topics: like-events / view-events
            ▲
            │ publish/subscribe（閲覧者数）
       realtime-service (Cloud Run)
```

詳細は [docs/architecture.md](docs/architecture.md) を参照。

## 技術スタック

| レイヤー     | 技術                                                              |
| ------------ | ----------------------------------------------------------------- |
| フロント     | Next.js (Pages Router) + TypeScript + styled-components + Leaflet |
| API 変換     | grpc-gateway（HTTP/JSON → gRPC）                                  |
| バックエンド | Go + gRPC（property-service / like-service / realtime-service）   |
| proto 管理   | Buf                                                               |
| リアルタイム | Google Cloud Pub/Sub + SSE                                        |
| DB           | PostgreSQL（ローカルは Docker、本番は Cloud SQL）                 |
| ローカル     | Docker Compose（Pub/Sub エミュレータ含む）                        |
| 本番         | Cloud Run + Vercel                                                |
| CI/CD        | GitHub Actions                                                    |

## ディレクトリ構成

```
quina/
├── docs/                  # アーキテクチャ・セットアップ・デプロイ手順
├── proto/                 # Buf 管理の proto 定義（property/like/realtime）
├── gen/go/                # buf generate で生成されるGoコード（コミット対象）
├── internal/              # サービス横断の共通パッケージ
├── services/
│   ├── property-service/  # 物件CRUD（gRPC + PostgreSQL）
│   ├── like-service/      # いいね（gRPC + Pub/Sub publish）
│   └── realtime-service/  # Pub/Sub subscribe → SSE 配信
├── gateway/               # grpc-gateway
├── frontend/              # Next.js
├── build/Dockerfile       # Goサービス共通のDockerfile
├── db/init/               # PostgreSQL 初期化SQL
├── docker-compose.yml
└── Makefile
```

## クイックスタート

前提: Docker / Docker Compose、（コード生成する場合）[Buf](https://buf.build/docs/installation)、Go 1.25+、Node 20+。

```bash
# バックエンド一式（postgres / pubsub エミュレータ / 各サービス / gateway）を起動
make dev

# 別ターミナルでフロントエンドを起動
make fe-dev
# → http://localhost:3110
```

フロントも含めてまとめて Docker で起動する場合:

```bash
make dev-full
```

詳細な手順とポート一覧は [docs/local-setup.md](docs/local-setup.md) を参照。

## よく使うコマンド

```bash
make help        # タスク一覧
make proto       # buf でコード生成
make build       # 全Goパッケージのビルド
make test        # Goテスト
make dev         # バックエンド起動（compose）
make down        # 停止
make clean       # ボリュームごと削除
```

## デプロイ

Cloud Run（バックエンド）+ Vercel（フロント）への手順は [docs/deploy.md](docs/deploy.md) を参照。
