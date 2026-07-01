import { useEffect, useState } from "react";
import styled from "styled-components";

import { api } from "@/lib/api";
import { subscribeProperty } from "@/lib/realtime";
import { getClientId, getUserId } from "@/lib/user";
import { Property, STATUS_COLOR, STATUS_LABEL } from "@/lib/types";

const Wrap = styled.div`
  width: 220px;
`;

const Badge = styled.span<{ $status: Property["status"] }>`
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 11px;
  color: #fff;
  background: ${(p) => STATUS_COLOR[p.$status]};
`;

const Name = styled.h3`
  margin: 8px 0 4px;
  font-size: 15px;
`;

const Meta = styled.p`
  margin: 2px 0;
  font-size: 12px;
  color: #475569;
`;

const Stats = styled.div`
  display: flex;
  gap: 10px;
  margin: 10px 0;
`;

const Stat = styled.div`
  flex: 1;
  background: #f1f5f9;
  border-radius: 8px;
  padding: 6px 8px;
  text-align: center;
  span {
    display: block;
    font-size: 10px;
    color: #64748b;
  }
  strong {
    font-size: 16px;
  }
`;

const Live = styled.span`
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ef4444;
  margin-right: 4px;
  animation: pulse 1.4s infinite;
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.3; }
  }
`;

const LikeButton = styled.button<{ $liked: boolean }>`
  width: 100%;
  padding: 8px;
  border-radius: 999px;
  border: none;
  cursor: pointer;
  font-size: 14px;
  color: #fff;
  background: ${(p) => (p.$liked ? "#e11d48" : "#94a3b8")};
  &:active { transform: scale(0.97); }
`;

export interface PropertyPopupProps {
  property: Property;
  // ポップアップが開いている物件だけリアルタイム購読する（SSE接続数を抑える）。
  active: boolean;
}

export default function PropertyPopup({ property, active }: PropertyPopupProps) {
  const [likeCount, setLikeCount] = useState(property.likeCount);
  const [viewCount, setViewCount] = useState(0);
  const [liked, setLiked] = useState(false);

  // 開いたときに現在のいいね状態を取得。
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const userId = getUserId();
    (async () => {
      try {
        const { likes, likeCount } = await api.listLikes(property.id);
        if (cancelled) return;
        setLikeCount(likeCount);
        setLiked(likes.some((l) => l.userId === userId));
      } catch {
        // 取得失敗時は property.likeCount のまま表示。
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, property.id]);

  // リアルタイム購読（いいね数・閲覧者数）。開いている間だけ接続する。
  useEffect(() => {
    if (!active) return;
    const unsub = subscribeProperty(property.id, getClientId(), {
      onLike: setLikeCount,
      onViewCount: setViewCount,
    });
    return unsub;
  }, [active, property.id]);

  const onToggle = async () => {
    setLiked((v) => !v); // 楽観的更新
    try {
      const res = await api.toggleLike(property.id, getUserId());
      setLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch {
      setLiked((v) => !v); // 失敗したら戻す
    }
  };

  return (
    <Wrap>
      <Badge $status={property.status}>{STATUS_LABEL[property.status]}</Badge>
      <Name>{property.name}</Name>
      <Meta>📍 {property.address}</Meta>
      <Meta>👤 {property.ownerName || "—"}</Meta>
      <Meta>☎ {property.phoneNumber || "—"}</Meta>

      <Stats>
        <Stat>
          <span>
            <Live />
            閲覧中
          </span>
          <strong>{viewCount}</strong>
        </Stat>
        <Stat>
          <span>いいね</span>
          <strong>♥ {likeCount}</strong>
        </Stat>
      </Stats>

      <LikeButton $liked={liked} onClick={onToggle}>
        {liked ? "♥ いいね済み" : "♡ いいねする"}
      </LikeButton>
    </Wrap>
  );
}
