import { useRouter } from "next/router";

import PropertyForm from "@/components/PropertyForm";
import { api, PropertyInput } from "@/lib/api";

export default function AdminNewPage() {
  const router = useRouter();

  const onSubmit = async (input: PropertyInput) => {
    await api.createProperty(input);
    router.push("/admin");
  };

  return (
    <div>
      <button onClick={() => router.push("/admin")} style={{ marginBottom: 16 }}>
        ← 管理画面へ戻る
      </button>
      <h1>新規物件の登録</h1>
      <PropertyForm submitLabel="登録する" onSubmit={onSubmit} />
    </div>
  );
}
