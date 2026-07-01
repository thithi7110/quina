// Package env は環境変数を読むための小さなヘルパー。
package env

import (
	"log"
	"os"
)

// Get は環境変数を取得し、未設定なら fallback を返す。
func Get(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

// MustGet は環境変数を取得し、未設定なら fatal で終了する。
func MustGet(key string) string {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		log.Fatalf("required environment variable %s is not set", key)
	}
	return v
}
