# 全Goサービス共通のマルチステージビルド。
# CMD_PATH ビルド引数でビルド対象（例: ./services/property-service）を切り替える。
FROM golang:1.25-alpine AS build
WORKDIR /src

# 依存解決を先に行ってレイヤキャッシュを効かせる。
COPY go.mod go.sum ./
RUN go mod download

COPY . .

ARG CMD_PATH=./services/property-service
RUN CGO_ENABLED=0 GOOS=linux go build -o /out/app "${CMD_PATH}"

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/app /app
USER nonroot:nonroot
ENTRYPOINT ["/app"]
