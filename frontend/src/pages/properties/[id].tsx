import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import styled from "styled-components";

import { api } from "@/lib/api";
import { subscribeProperty } from "@/lib/realtime";
import { getClientId, getUserId } from "@/lib/user";
import { Property, STATUS_COLOR, STATUS_LABEL } from "@/lib/types";

const Panel = styled.div`
  background: #fff;
  border-radius: 12px;
  padding: 24px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  max-width: 640px;
`;

const Badge = styled.span<{ $color: string }>`
  display: inline-block;
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 13px;
  color: #fff;
  background: ${(p) => p.$color};
`;

const Row = styled.div`
  display: flex;
  gap: 24px;
  margin: 18px 0;
  flex-wrap: wrap;
`;

const Stat = styled.div`
  background: #f1f5f9;
  border-radius: 10px;
  padding: 12px 18px;
  min-width: 130px;
  span {
    display: block;
    font-size: 12px;
    color: #64748b;
  }
  strong {
    font-size: 22px;
  }
`;

const Live = styled.span`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ef4444;
  margin-right: 6px;
  animation: pulse 1.4s infinite;
  @keyframes pulse {
    0% { opacity: 1; }
    50% { opacity: 0.3; }
    100% { opacity: 1; }
  }
`;

const LikeButton = styled.button<{ $liked: boolean }>`
  padding: 12px 24px;
  border-radius: 999px;
  border: none;
  cursor: pointer;
  font-size: 16px;
  color: #fff;
  background: ${(p) => (p.$liked ? "#e11d48" : "#94a3b8")};
  transition: background 0.15s ease, transform 0.1s ease;
  &:active { transform: scale(0.96); }
`;

const Meta = styled.p`
  margin: 6px 0;
  color: #334155;
`;

export default function PropertyDetailPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";

  const [property, setProperty] = useState<Property | null>(null);
  const [likeCount, setLikeCount] = useState(0);
  const [viewCount, setViewCount] = useState(0);
  const [liked, setLiked] = useState(false);
  const [error, setError] = useState("");

  // 物件情報といいね状態の初期取得。
  useEffect(() => {
    if (!id) return;
    const userId = getUserId();
    (async () => {
      try {
        const p = await api.getProperty(id);
        setProperty(p);
        setLikeCount(p.likeCount);
        const { likes } = await api.listLikes(id);
        setLiked(likes.some((l) => l.userId === userId));
      } catch (e) {
        setError(String(e));
      }
    })();
  }, [id]);

  // リアルタイム購読（いいね数・閲覧者数）。
  useEffect(() => {
    if (!id) return;
    const unsub = subscribeProperty(id, getClientId(), {
      onLike: setLikeCount,
      onViewCount: setViewCount,
    });
    return unsub;
  }, [id]);

  const onToggleLike = async () => {
    if (!id) return;
    // 楽観的更新。
    setLiked((v) => !v);
    try {
      const res = await api.toggleLike(id, getUserId());
      setLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch (e) {
      setError(String(e));
    }
  };

  if (error) return <p style={{ color: "#dc2626" }}>エラー: {error}</p>;
  if (!property) return <p>読み込み中…</p>;

  return (
    <div>
      <button onClick={() => router.push("/")} style={{ marginBottom: 16 }}>
        ← 一覧へ戻る
      </button>
      <Panel>
        <Badge $color={STATUS_COLOR[property.status]}>
          {STATUS_LABEL[property.status]}
        </Badge>
        <h1 style={{ margin: "12px 0" }}>{property.name}</h1>
        <Meta>📍 {property.address}</Meta>
        <Meta>👤 持ち主: {property.ownerName || "—"}</Meta>
        <Meta>☎ {property.phoneNumber || "—"}</Meta>

        <Row>
          <Stat>
            <span>
              <Live />
              いま見ている人
            </span>
            <strong>{viewCount}</strong>
          </Stat>
          <Stat>
            <span>いいね</span>
            <strong>♥ {likeCount}</strong>
          </Stat>
        </Row>

        <LikeButton $liked={liked} onClick={onToggleLike}>
          {liked ? "♥ いいね済み" : "♡ いいねする"}
        </LikeButton>
      </Panel>
    </div>
  );
}
