-- quina スキーマ初期化
-- property-service と like-service が共有する PostgreSQL データベース。
-- （学習用のため単一DBを共有。本番では各サービスでDBを分離するのが望ましい。）

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS properties (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name         TEXT        NOT NULL,
    address      TEXT        NOT NULL,
    owner_name   TEXT        NOT NULL DEFAULT '',
    phone_number TEXT        NOT NULL DEFAULT '',
    status       TEXT        NOT NULL DEFAULT 'vacant'
                 CHECK (status IN ('vacant', 'active', 'completed')),
    latitude     DOUBLE PRECISION NOT NULL DEFAULT 0,
    longitude    DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_properties_status ON properties (status);
CREATE INDEX IF NOT EXISTS idx_properties_lat_lng ON properties (latitude, longitude);

CREATE TABLE IF NOT EXISTS likes (
    property_id UUID        NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
    user_id     TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (property_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_likes_property ON likes (property_id);

-- 動作確認用のサンプルデータ（東京近郊の物件）
INSERT INTO properties (name, address, owner_name, phone_number, status, latitude, longitude)
VALUES
    ('恵比寿ガーデンレジデンス', '東京都渋谷区恵比寿4-20-3', '山田太郎', '03-1111-2222', 'vacant', 35.6467, 139.7100),
    ('代官山テラスハウス', '東京都渋谷区代官山町10-1', '佐藤花子', '03-3333-4444', 'active', 35.6485, 139.7030),
    ('中目黒リバーサイド', '東京都目黒区上目黒1-2-3', '鈴木一郎', '03-5555-6666', 'completed', 35.6440, 139.6990)
ON CONFLICT DO NOTHING;
