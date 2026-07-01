# quina 開発用 Makefile
.DEFAULT_GOAL := help

# ---- 設定 ----
COMPOSE := docker compose
BUF     := buf

## help: タスク一覧を表示
.PHONY: help
help:
	@grep -E '^## ' $(MAKEFILE_LIST) | sed -E 's/^## /  /'

## proto: buf でコード生成（gen/go 配下）
.PHONY: proto
proto:
	cd proto && $(BUF) dep update && $(BUF) generate

## proto-lint: proto の lint
.PHONY: proto-lint
proto-lint:
	cd proto && $(BUF) lint

## tidy: go.mod 整理
.PHONY: tidy
tidy:
	go mod tidy

## build: 全Goパッケージをビルド
.PHONY: build
build:
	go build ./...

## test: Goテスト実行
.PHONY: test
test:
	go test ./...

## dev: docker compose でバックエンド一式を起動（postgres/pubsub/各サービス/gateway）
.PHONY: dev
dev:
	$(COMPOSE) up --build

## dev-full: フロントエンドも含めて全部起動
.PHONY: dev-full
dev-full:
	$(COMPOSE) --profile full up --build

## down: コンテナ停止・削除
.PHONY: down
down:
	$(COMPOSE) down

## clean: ボリュームも含め全削除（DBデータも消える）
.PHONY: clean
clean:
	$(COMPOSE) down -v

## logs: 全サービスのログを追跡
.PHONY: logs
logs:
	$(COMPOSE) logs -f

## fe-dev: フロントエンドをローカル（ホスト）で起動
.PHONY: fe-dev
fe-dev:
	cd frontend && npm install && npm run dev
