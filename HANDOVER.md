# 作業引き継ぎ指示書

## プロジェクト概要

賃貸物件管理 Web アプリ「quina」を `/Users/naitokenji/work/private/quina`（現在空）に構築してください。

## 目的

技術キャッチアップ。以下の 2 点を重点的に学ぶ：

- **Go / gRPC / grpc-gateway / Buf**
- **Google Cloud Pub/Sub による非同期リアルタイム処理**

## 機能要件

**管理者**

- 物件の CRUD（物件名・住所・持ち主・電話番号・状況）
- 地図上に物件を配置・表示
- 物件ごとのいいね数・いいねユーザー一覧確認
- 状況: `vacant`（空き）/ `active`（契約中）/ `completed`（契約完了）

**一般ユーザー**

- 物件一覧（条件絞り込み・地図ドラッグ絞り込み）
- 物件閲覧者数のリアルタイム表示
- いいね（リアルタイムで他ユーザーに反映）

## 技術スタック

| レイヤー     | 技術                                                                           |
| ------------ | ------------------------------------------------------------------------------ |
| フロント     | Next.js (Pages Router) + TypeScript + styled-components                        |
| API 変換     | grpc-gateway（HTTP/JSON → gRPC）                                               |
| バックエンド | Go + gRPC（Microservices: property-service / like-service / realtime-service） |
| proto 管理   | Buf                                                                            |
| リアルタイム | Google Cloud Pub/Sub                                                           |
| DB           | PostgreSQL（Cloud SQL、ローカルは Docker）                                     |
| ローカル     | Docker Compose（Pub/Sub エミュレータ含む）                                     |
| 本番         | Cloud Run + Vercel                                                             |
| CI/CD        | GitHub Actions                                                                 |

## アーキテクチャ

```
Next.js (Vercel)
  │ HTTP/JSON
  ▼
grpc-gateway (Cloud Run)
  │ gRPC
  ├──▶ property-service (Cloud Run)
  └──▶ like-service (Cloud Run)
            │ Pub/Sub publish
            ▼
       Cloud Pub/Sub
       topic: like-events
       topic: view-events
            │ subscribe
            ▼
       realtime-service (Cloud Run)
       WebSocket/SSE → フロントへ配信
            │
            ▼
       PostgreSQL (Cloud SQL)
```

## proto ファイルイメージ

```proto
// property/v1/property.proto
service PropertyService {
  rpc ListProperties(ListPropertiesRequest) returns (ListPropertiesResponse);
  rpc GetProperty(GetPropertyRequest) returns (GetPropertyResponse);
  rpc CreateProperty(CreatePropertyRequest) returns (CreatePropertyResponse);
  rpc UpdateProperty(UpdatePropertyRequest) returns (UpdatePropertyResponse);
  rpc DeleteProperty(DeletePropertyRequest) returns (DeletePropertyResponse);
}

// like/v1/like.proto
service LikeService {
  rpc ToggleLike(ToggleLikeRequest) returns (ToggleLikeResponse);
  rpc ListLikes(ListLikesRequest) returns (ListLikesResponse);
}

// realtime/v1/realtime.proto
service RealtimeService {
  rpc SubscribeProperty(SubscribePropertyRequest)
    returns (stream PropertyEvent);
}
```

## ディレクトリ構成（想定）

```
quina/
├── docs/                     # アーキテクチャ・セットアップ・デプロイ手順
├── proto/
│   ├── buf.yaml
│   ├── buf.gen.yaml
│   ├── property/v1/
│   ├── like/v1/
│   └── realtime/v1/
├── services/
│   ├── property-service/
│   ├── like-service/
│   └── realtime-service/
├── gateway/
├── frontend/
├── docker-compose.yml
├── Makefile
└── README.md
```

## 進め方

1. **ローカル Docker Compose で動くものを作る**
2. **動作確認後に Cloud Run へデプロイ**

## 作業開始指示

以下の順で実装してください：

1. `README.md` + `docs/` 配下のドキュメント整備（アーキテクチャ・ローカルセットアップ・デプロイ手順）
2. Buf セットアップ（`buf.yaml` / `buf.gen.yaml`）+ proto 定義 3 本
3. `docker-compose.yml`（PostgreSQL + Pub/Sub エミュレータ + 各サービス）
4. `Makefile`（`make dev` でローカル起動、`make proto` でコード生成など）
5. `property-service` Go 実装（gRPC + PostgreSQL）
6. `grpc-gateway` 実装
7. `like-service` 実装 + Pub/Sub publish
8. `realtime-service` 実装（subscribe + WebSocket 配信）
9. `frontend` Next.js 実装
10. GitHub Actions CI 設定
11. Cloud Run デプロイ手順ドキュメント

**ドキュメントは各ステップで必ず残すこと。**
