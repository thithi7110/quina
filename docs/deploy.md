# デプロイ手順（Cloud Run + Vercel）

ローカルで動作確認できたら本番へ。バックエンド3サービス + gateway を **Cloud Run**、
フロントを **Vercel**、DB を **Cloud SQL (PostgreSQL)**、リアルタイムを **Cloud Pub/Sub** で動かします。

> 学習用の最小構成です。本番運用では IAM・VPC・シークレット管理・スケール設定の見直しが必要です。

## 0. 前提

```bash
gcloud auth login
gcloud config set project <PROJECT_ID>
gcloud services enable run.googleapis.com sqladmin.googleapis.com pubsub.googleapis.com artifactregistry.googleapis.com
```

Artifact Registry リポジトリを作成:

```bash
gcloud artifacts repositories create quina \
  --repository-format=docker --location=asia-northeast1
```

## 1. Cloud SQL（PostgreSQL）

```bash
gcloud sql instances create quina-db \
  --database-version=POSTGRES_16 --tier=db-f1-micro --region=asia-northeast1
gcloud sql databases create quina --instance=quina-db
gcloud sql users set-password postgres --instance=quina-db --password=<DB_PASSWORD>
```

`db/init/001_schema.sql` を Cloud SQL に適用（Cloud SQL Auth Proxy 経由など）:

```bash
psql "host=127.0.0.1 user=postgres dbname=quina" -f db/init/001_schema.sql
```

接続文字列（Cloud Run からは Cloud SQL コネクタ or Unix ソケットを利用）:

```
postgres://postgres:<DB_PASSWORD>@/quina?host=/cloudsql/<PROJECT_ID>:asia-northeast1:quina-db
```

## 2. Pub/Sub トピック

サービスは起動時にトピックを作成しますが、明示的に作っておくのが安全です。

```bash
gcloud pubsub topics create like-events
gcloud pubsub topics create view-events
```

## 3. イメージのビルドとプッシュ

各 Go サービスは共通の `build/Dockerfile` を `CMD_PATH` で切り替えてビルドします。

```bash
REGION=asia-northeast1
REPO=$REGION-docker.pkg.dev/<PROJECT_ID>/quina

for svc in property-service like-service realtime-service; do
  docker build -f build/Dockerfile --build-arg CMD_PATH=./services/$svc \
    -t $REPO/$svc:latest .
  docker push $REPO/$svc:latest
done

# gateway
docker build -f build/Dockerfile --build-arg CMD_PATH=./gateway -t $REPO/gateway:latest .
docker push $REPO/gateway:latest
```

> Apple Silicon などでビルドする場合は `--platform linux/amd64` を付けてください。

## 4. Cloud Run へデプロイ

Cloud Run はコンテナの `$PORT`（既定 8080）でリッスンする必要があります。各サービスは
`PORT` 環境変数を尊重するため、デプロイ時に `--port` を合わせます。

```bash
REGION=asia-northeast1
REPO=$REGION-docker.pkg.dev/<PROJECT_ID>/quina
SQL=<PROJECT_ID>:asia-northeast1:quina-db
DB_URL='postgres://postgres:<DB_PASSWORD>@/quina?host=/cloudsql/'$SQL

# property-service（内部向け）
gcloud run deploy property-service --image $REPO/property-service:latest \
  --region $REGION --port 8081 --no-allow-unauthenticated \
  --add-cloudsql-instances $SQL --set-env-vars "PORT=8081,DATABASE_URL=$DB_URL"

# like-service（内部向け / Pub/Sub publish）
gcloud run deploy like-service --image $REPO/like-service:latest \
  --region $REGION --port 8082 --no-allow-unauthenticated \
  --add-cloudsql-instances $SQL \
  --set-env-vars "PORT=8082,DATABASE_URL=$DB_URL,PUBSUB_PROJECT_ID=<PROJECT_ID>,LIKE_EVENTS_TOPIC=like-events"

# realtime-service（公開 / SSE）
gcloud run deploy realtime-service --image $REPO/realtime-service:latest \
  --region $REGION --port 8083 --allow-unauthenticated \
  --set-env-vars "PORT=8083,PUBSUB_PROJECT_ID=<PROJECT_ID>,LIKE_EVENTS_TOPIC=like-events,VIEW_EVENTS_TOPIC=view-events"

# gateway（公開 / property・like を集約）
gcloud run deploy gateway --image $REPO/gateway:latest \
  --region $REGION --port 8080 --allow-unauthenticated \
  --set-env-vars "PORT=8080,PROPERTY_SERVICE_ADDR=<property-run-host>:443,LIKE_SERVICE_ADDR=<like-run-host>:443"
```

> **サービス間通信の注意**: gateway → property/like の gRPC は、内部向けに設定した
> Cloud Run のURL（443/TLS）に対して行います。`insecure` で接続している現状の実装は
> ローカル用です。本番では gateway 側のダイヤルを TLS + 認証トークン付きに変更してください
> （`gateway/main.go` の `dialOpts`）。学習目的では一旦 `--allow-unauthenticated` の
>  内部サービスに HTTP/2 で接続する構成でも動作確認できます。

### realtime-service のスケールに関する注意

SSE は長時間接続のため、Cloud Run の同時実行数・タイムアウト（最大3600秒）を調整します。

```bash
gcloud run services update realtime-service --region $REGION \
  --timeout 3600 --concurrency 200 --min-instances 1
```

## 5. Vercel（フロント）

`frontend/` を Vercel にデプロイし、環境変数を設定します。

| 環境変数 | 値 |
|---------|---|
| `NEXT_PUBLIC_GATEWAY_URL` | gateway の Cloud Run URL |
| `NEXT_PUBLIC_REALTIME_URL` | realtime-service の Cloud Run URL |

```bash
cd frontend
vercel --prod
```

デプロイ後、gateway 側のCORS（`gateway/main.go` の `withCORS`）で Vercel ドメインを
許可していることを確認してください（現状は `*` 許可）。

## 6. CI/CD

`.github/workflows/ci.yml` で push 時に proto lint / Go build・vet / frontend ビルドを実行します。
本番デプロイを自動化する場合は、このワークフローに Workload Identity 連携と
上記 `gcloud run deploy` ステップを追加してください。
