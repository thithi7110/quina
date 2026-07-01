# アーキテクチャ

## 全体像

quina はマイクロサービス構成の学習用アプリです。フロントエンドからは HTTP/JSON だけを扱い、
内部は gRPC で通信します。リアルタイム性は Pub/Sub と SSE で実現します。

```
                 ┌─────────────────────────────┐
                 │        Next.js (Vercel)      │
                 │  - 物件一覧 / 地図 / 管理画面   │
                 └───────┬───────────────┬──────┘
            HTTP/JSON    │               │  SSE（イベント受信）
                         ▼               ▼
                ┌──────────────┐   ┌──────────────────┐
                │ grpc-gateway │   │ realtime-service │
                └──────┬───────┘   └───────▲──────────┘
                  gRPC │                    │ subscribe
            ┌──────────┴──────────┐         │
            ▼                     ▼         │
   ┌──────────────────┐  ┌──────────────┐   │
   │ property-service │  │ like-service │   │
   │  (CRUD)          │  │  (いいね)     │   │
   └────────┬─────────┘  └──────┬───────┘   │
            │ SQL               │ SQL       │
            ▼                   ▼  publish  │
        ┌───────────────────────┐  │        │
        │      PostgreSQL        │  ▼        │
        └───────────────────────┘ Cloud Pub/Sub
                                  topics:
                                   - like-events
                                   - view-events  ◀── realtime が +1/-1 を publish
```

## 各コンポーネント

### gateway（grpc-gateway）
- HTTP/JSON を gRPC に変換するリバースプロキシ。
- `property-service` と `like-service` の2サービスを1つのHTTPエンドポイントに集約。
- HTTPルーティングは proto の `google.api.http` アノテーションから自動生成。
- フロントからのCORSを許可。

### property-service
- 物件のCRUDを担う gRPC サービス。
- PostgreSQL の `properties` テーブルを操作。
- `like_count` は `likes` テーブルへの相関サブクエリで都度算出（読み取り専用参照）。

### like-service
- いいねのトグルと一覧を担う gRPC サービス。
- `likes` テーブルをトランザクションで更新（存在すれば削除、なければ挿入）。
- 更新後の最新いいね数を **`like-events` トピックに publish**。

### realtime-service
- フロントへ **SSE**（Server-Sent Events）でイベントを配信。
- `like-events` を subscribe → 該当物件の購読者へ「いいね数」を配信。
- 閲覧者数は SSE 接続/切断時に **`view-events` に +1/-1 を publish**。
  自身も `view-events` を subscribe し、全インスタンスで閲覧者数を集計してから配信する。
- DB は持たない（イベント中継とインメモリの閲覧者数管理のみ）。

## データの流れ（いいねの例）

1. ユーザーが詳細画面で「いいね」を押す。
2. フロント → gateway（`POST /v1/properties/{id}/likes/toggle`）→ like-service（gRPC）。
3. like-service が `likes` を更新し、最新いいね数を `like-events` に publish。
4. realtime-service が `like-events` を受信し、その物件をSSE購読中の全クライアントへ配信。
5. 各クライアントの「いいね数」がリアルタイムに更新される。

## 閲覧者数の流れ

1. ユーザーが物件詳細を開くと、フロントが realtime-service の SSE に接続。
2. realtime-service が `view-events` に `+1` を publish。
3. 全 realtime-service インスタンスが `view-events` を受信し、物件ごとの閲覧者数を更新。
4. 更新後の人数を、その物件の購読者へSSEで配信。
5. タブを閉じる/離脱すると `-1` が publish され、同様に反映される。

> **なぜ閲覧者数も Pub/Sub 経由か:** Cloud Run は複数インスタンスにスケールする。
> 各インスタンスはローカルのSSE接続しか把握できないため、Pub/Sub を通じて
> 全インスタンスの増減を共有することで、正しい合計人数を算出できる。

## 設計上の割り切り（学習用）

- **DB共有**: 本来サービスごとにDBを分けるべきだが、学習用に単一の PostgreSQL を
  property/like で共有している。
- **エミュレータのサブスクリプション**: realtime-service は起動ごとに一意な
  サブスクリプションを作るため、ローカルでは再起動を繰り返すと未使用サブスクリプションが
  残る。本番では適切なライフサイクル管理が必要。
- **認証なし**: ユーザーIDはブラウザの localStorage で払い出す匿名ID。
