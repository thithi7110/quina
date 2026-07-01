import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import styled from "styled-components";

import PropertyForm from "@/components/PropertyForm";
import { api, PropertyInput } from "@/lib/api";
import { Like, Property } from "@/lib/types";

const LikePanel = styled.div`
  background: #fff;
  border-radius: 12px;
  padding: 20px 24px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  max-width: 520px;
  margin-top: 24px;
`;

const LikeRow = styled.div`
  display: flex;
  justify-content: space-between;
  padding: 8px 0;
  border-bottom: 1px solid #f1f5f9;
  font-size: 14px;
  color: #334155;
`;

export default function AdminEditPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";

  const [property, setProperty] = useState<Property | null>(null);
  const [likes, setLikes] = useState<Like[]>([]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      setProperty(await api.getProperty(id));
      const { likes } = await api.listLikes(id);
      setLikes(likes);
    })();
  }, [id]);

  const onSubmit = async (input: PropertyInput) => {
    await api.updateProperty(id, input);
    router.push("/admin");
  };

  if (!property) return <p>読み込み中…</p>;

  return (
    <div>
      <button onClick={() => router.push("/admin")} style={{ marginBottom: 16 }}>
        ← 管理画面へ戻る
      </button>
      <h1>物件の編集</h1>
      <PropertyForm
        initial={property}
        submitLabel="更新する"
        onSubmit={onSubmit}
      />

      <LikePanel>
        <h3 style={{ marginTop: 0 }}>いいねしたユーザー（{likes.length}件）</h3>
        {likes.map((l) => (
          <LikeRow key={l.userId}>
            <span>{l.userId}</span>
            <span style={{ color: "#94a3b8" }}>
              {new Date(l.createdAt).toLocaleString("ja-JP")}
            </span>
          </LikeRow>
        ))}
        {likes.length === 0 && (
          <p style={{ color: "#64748b" }}>まだいいねがありません。</p>
        )}
      </LikePanel>
    </div>
  );
}
