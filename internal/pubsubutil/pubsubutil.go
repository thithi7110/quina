// Package pubsubutil は Cloud Pub/Sub（およびエミュレータ）を扱う薄いヘルパー。
package pubsubutil

import (
	"context"
	"fmt"

	"cloud.google.com/go/pubsub"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// isAlreadyExists は複数サービスが同じトピック/サブスクリプションを同時に作成した際の競合を判定する。
func isAlreadyExists(err error) bool {
	return status.Code(err) == codes.AlreadyExists
}

// NewClient は PUBSUB_PROJECT_ID 用のクライアントを生成する。
// PUBSUB_EMULATOR_HOST が設定されていればSDKが自動的にエミュレータへ接続する。
func NewClient(ctx context.Context, projectID string) (*pubsub.Client, error) {
	return pubsub.NewClient(ctx, projectID)
}

// EnsureTopic は topic が無ければ作成し、ハンドルを返す。
func EnsureTopic(ctx context.Context, client *pubsub.Client, topicID string) (*pubsub.Topic, error) {
	topic := client.Topic(topicID)
	ok, err := topic.Exists(ctx)
	if err != nil {
		return nil, fmt.Errorf("check topic %s: %w", topicID, err)
	}
	if !ok {
		if topic, err = client.CreateTopic(ctx, topicID); err != nil {
			if isAlreadyExists(err) {
				// 別サービスが先に作成済み。ハンドルを取り直して続行。
				return client.Topic(topicID), nil
			}
			return nil, fmt.Errorf("create topic %s: %w", topicID, err)
		}
	}
	return topic, nil
}

// EnsureSubscription は topic に対する subscription を作成（または取得）する。
// 各インスタンスが全メッセージを受信できるよう、呼び出し側で一意の subID を渡す想定。
func EnsureSubscription(ctx context.Context, client *pubsub.Client, subID string, topic *pubsub.Topic) (*pubsub.Subscription, error) {
	sub := client.Subscription(subID)
	ok, err := sub.Exists(ctx)
	if err != nil {
		return nil, fmt.Errorf("check subscription %s: %w", subID, err)
	}
	if !ok {
		if sub, err = client.CreateSubscription(ctx, subID, pubsub.SubscriptionConfig{
			Topic: topic,
		}); err != nil {
			if isAlreadyExists(err) {
				return client.Subscription(subID), nil
			}
			return nil, fmt.Errorf("create subscription %s: %w", subID, err)
		}
	}
	return sub, nil
}
