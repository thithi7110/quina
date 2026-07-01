import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import styled from "styled-components";

import { api } from "@/lib/api";
import { subscribeLikeEvents } from "@/lib/realtime";
import { Property, STATUS_COLOR, STATUS_LABEL } from "@/lib/types";

const PropertyMap = dynamic(() => import("@/components/PropertyMap"), {
  ssr: false,
});

const Bar = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
`;

const NewLink = styled(Link)`
  padding: 9px 16px;
  background: #2563eb;
  color: #fff;
  border-radius: 8px;
  font-size: 14px;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  background: #fff;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  th, td {
    text-align: left;
    padding: 12px 14px;
    border-bottom: 1px solid #eef2f7;
    font-size: 14px;
  }
  th { background: #f8fafc; color: #475569; }
`;

const Badge = styled.span<{ $status: Property["status"] }>`
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  color: #fff;
  background: ${(p) => STATUS_COLOR[p.$status]};
`;

const Actions = styled.div`
  display: flex;
  gap: 10px;
  button, a { font-size: 13px; cursor: pointer; }
  button {
    border: none;
    background: none;
    color: #dc2626;
    padding: 0;
  }
`;

export default function AdminListPage() {
  const [properties, setProperties] = useState<Property[]>([]);

  const load = useCallback(async () => {
    setProperties(await api.listProperties());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 全物件のいいねイベントを購読し、一覧のいいね数をリアルタイム更新する。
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

  const onDelete = async (id: string, name: string) => {
    if (!confirm(`「${name}」を削除しますか？`)) return;
    await api.deleteProperty(id);
    await load();
  };

  return (
    <div>
      <Bar>
        <h1>物件管理</h1>
        <NewLink href="/admin/new">＋ 新規物件</NewLink>
      </Bar>

      <div style={{ marginBottom: 20 }}>
        <PropertyMap properties={properties} richPopup={false} height={320} />
      </div>

      <Table>
        <thead>
          <tr>
            <th>物件名</th>
            <th>住所</th>
            <th>持ち主</th>
            <th>状況</th>
            <th>♥</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {properties.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.address}</td>
              <td>{p.ownerName || "—"}</td>
              <td>
                <Badge $status={p.status}>{STATUS_LABEL[p.status]}</Badge>
              </td>
              <td>{p.likeCount}</td>
              <td>
                <Actions>
                  <Link href={`/admin/${p.id}`}>編集</Link>
                  <button onClick={() => onDelete(p.id, p.name)}>削除</button>
                </Actions>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {properties.length === 0 && (
        <p style={{ color: "#64748b" }}>物件がまだありません。</p>
      )}
    </div>
  );
}
