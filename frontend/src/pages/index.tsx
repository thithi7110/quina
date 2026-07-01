import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";

import { api } from "@/lib/api";
import { subscribeLikeEvents } from "@/lib/realtime";
import {
  MapBounds,
  Property,
  PropertyStatus,
  STATUS_COLOR,
  STATUS_LABEL,
} from "@/lib/types";

// Leaflet はブラウザ専用のため SSR を無効化して読み込む。
const PropertyMap = dynamic(() => import("@/components/PropertyMap"), {
  ssr: false,
  loading: () => <MapSkeleton>地図を読み込み中…</MapSkeleton>,
});

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;
`;

const Select = styled.select`
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  background: #fff;
`;

const Input = styled.input`
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  min-width: 220px;
`;

const Toggle = styled.label`
  display: flex;
  gap: 6px;
  align-items: center;
  font-size: 14px;
  color: #475569;
`;

const MapSkeleton = styled.div`
  height: 420px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #e2e8f0;
  border-radius: 12px;
  color: #64748b;
`;

const Grid = styled.div`
  margin-top: 20px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
`;

const Card = styled.div<{ $selected: boolean }>`
  background: #fff;
  border-radius: 12px;
  padding: 16px;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  border: 2px solid ${(p) => (p.$selected ? "#2563eb" : "transparent")};
  transition: transform 0.1s ease, box-shadow 0.1s ease;
  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }
`;

const Badge = styled.span<{ $status: PropertyStatus }>`
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  color: #fff;
  background: ${(p) => STATUS_COLOR[p.$status]};
`;

const Title = styled.h3`
  margin: 8px 0 4px;
  font-size: 16px;
`;

const Meta = styled.p`
  margin: 2px 0;
  font-size: 13px;
  color: #64748b;
`;

export default function HomePage() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [status, setStatus] = useState<PropertyStatus | "">("");
  const [keyword, setKeyword] = useState("");
  const [useBounds, setUseBounds] = useState(false);
  const [bounds, setBounds] = useState<MapBounds | undefined>();
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const mapRef = useRef<HTMLDivElement>(null);
  const debounce = useRef<ReturnType<typeof setTimeout>>();

  const fetchProperties = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listProperties({
        status: status || undefined,
        keyword: keyword || undefined,
        bounds: useBounds ? bounds : undefined,
      });
      setProperties(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [status, keyword, useBounds, bounds]);

  // フィルタ変更時に取得（地図ドラッグ由来の bounds はデバウンス）。
  useEffect(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(fetchProperties, 300);
    return () => clearTimeout(debounce.current);
  }, [fetchProperties]);

  // 全物件のいいねイベントを購読し、一覧カードのいいね数をリアルタイム更新する。
  useEffect(() => {
    const unsub = subscribeLikeEvents({
      onLike: (propertyId, likeCount) => {
        setProperties((prev) =>
          prev.map((p) => (p.id === propertyId ? { ...p, likeCount } : p))
        );
      },
    });
    return unsub;
  }, []);

  // カードクリック: その物件を選択し、地図を画面内に見せる。
  const onSelectCard = (id: string) => {
    setSelectedId(id);
    mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div>
      <h1>物件をさがす</h1>
      <Toolbar>
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value as PropertyStatus | "")}
        >
          <option value="">すべての状況</option>
          <option value="vacant">空き</option>
          <option value="active">契約中</option>
          <option value="completed">契約完了</option>
        </Select>
        <Input
          placeholder="物件名・住所で検索"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <Toggle>
          <input
            type="checkbox"
            checked={useBounds}
            onChange={(e) => setUseBounds(e.target.checked)}
          />
          地図の表示範囲で絞り込む
        </Toggle>
        {loading && <span style={{ color: "#64748b" }}>読み込み中…</span>}
      </Toolbar>

      <div ref={mapRef}>
        <PropertyMap
          properties={properties}
          onBoundsChange={useBounds ? setBounds : undefined}
          selectedId={selectedId}
          onOpen={(id) => setSelectedId(id)}
          onClose={(id) =>
            setSelectedId((cur) => (cur === id ? null : cur))
          }
        />
      </div>

      <Grid>
        {properties.map((p) => (
          <Card
            key={p.id}
            $selected={selectedId === p.id}
            onClick={() => onSelectCard(p.id)}
          >
            <Badge $status={p.status}>{STATUS_LABEL[p.status]}</Badge>
            <Title>{p.name}</Title>
            <Meta>{p.address}</Meta>
            <Meta>♥ {p.likeCount} 件のいいね</Meta>
          </Card>
        ))}
      </Grid>
      {!loading && properties.length === 0 && (
        <p style={{ color: "#64748b" }}>該当する物件がありません。</p>
      )}
    </div>
  );
}
