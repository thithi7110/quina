import { useState } from "react";
import styled from "styled-components";

import { PropertyInput } from "@/lib/api";
import { geocodeAddress } from "@/lib/geocode";
import { PropertyStatus } from "@/lib/types";

const Form = styled.form`
  display: grid;
  gap: 14px;
  max-width: 520px;
  background: #fff;
  padding: 24px;
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
`;

const Field = styled.label`
  display: grid;
  gap: 4px;
  font-size: 13px;
  color: #475569;
  input,
  select {
    padding: 9px 11px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    font-size: 14px;
  }
`;

const TwoCol = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
`;

const Submit = styled.button`
  padding: 11px 18px;
  border: none;
  border-radius: 8px;
  background: #2563eb;
  color: #fff;
  font-size: 15px;
  cursor: pointer;
  &:disabled { opacity: 0.6; cursor: default; }
`;

const GeoButton = styled.button`
  justify-self: start;
  padding: 6px 12px;
  border: 1px solid #2563eb;
  border-radius: 8px;
  background: #eff6ff;
  color: #2563eb;
  font-size: 13px;
  cursor: pointer;
  &:disabled { opacity: 0.6; cursor: default; }
`;

const Hint = styled.p<{ $error?: boolean }>`
  margin: 0;
  font-size: 12px;
  color: ${(p) => (p.$error ? "#dc2626" : "#64748b")};
`;

export interface PropertyFormProps {
  initial?: Partial<PropertyInput>;
  submitLabel: string;
  onSubmit: (input: PropertyInput) => Promise<void>;
}

export default function PropertyForm({
  initial,
  submitLabel,
  onSubmit,
}: PropertyFormProps) {
  const [form, setForm] = useState<PropertyInput>({
    name: initial?.name ?? "",
    address: initial?.address ?? "",
    ownerName: initial?.ownerName ?? "",
    phoneNumber: initial?.phoneNumber ?? "",
    status: (initial?.status as PropertyStatus) ?? "vacant",
    latitude: initial?.latitude ?? 35.6465,
    longitude: initial?.longitude ?? 139.705,
  });
  const [busy, setBusy] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [geoMsg, setGeoMsg] = useState("");
  const [geoError, setGeoError] = useState(false);
  // 編集時（初期座標あり）は「座標は設定済み」とみなし、保存時に勝手に上書きしない。
  const [coordsSet, setCoordsSet] = useState(initial?.latitude !== undefined);

  const set = <K extends keyof PropertyInput>(key: K, value: PropertyInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  // 住所から緯度経度を取得してフォームに反映する。
  const runGeocode = async (address: string): Promise<PropertyInput | null> => {
    const result = await geocodeAddress(address);
    if (!result) return null;
    const next = { ...form, latitude: result.lat, longitude: result.lng };
    setForm(next);
    setCoordsSet(true);
    return next;
  };

  const onGeocodeClick = async () => {
    if (!form.address.trim()) {
      setGeoError(true);
      setGeoMsg("先に住所を入力してください。");
      return;
    }
    setGeocoding(true);
    setGeoError(false);
    setGeoMsg("");
    try {
      const next = await runGeocode(form.address);
      if (next) {
        setGeoMsg(
          `座標を設定しました（緯度 ${next.latitude.toFixed(5)}, 経度 ${next.longitude.toFixed(5)}）`
        );
      } else {
        setGeoError(true);
        setGeoMsg("住所から座標が見つかりませんでした。手入力してください。");
      }
    } catch {
      setGeoError(true);
      setGeoMsg("ジオコーディングに失敗しました。手入力してください。");
    } finally {
      setGeocoding(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      let payload = form;
      // 座標が未設定（新規で手入力もジオコーディングもしていない）なら、住所から自動取得を試みる。
      if (!coordsSet && form.address.trim()) {
        const next = await runGeocode(form.address);
        if (next) payload = next;
      }
      await onSubmit(payload);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={handleSubmit}>
      <Field>
        物件名
        <input
          required
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
        />
      </Field>
      <Field>
        住所
        <input
          required
          value={form.address}
          onChange={(e) => set("address", e.target.value)}
        />
      </Field>
      <GeoButton type="button" onClick={onGeocodeClick} disabled={geocoding}>
        {geocoding ? "取得中…" : "📍 住所から座標を取得"}
      </GeoButton>
      {geoMsg && <Hint $error={geoError}>{geoMsg}</Hint>}
      {!geoMsg && (
        <Hint>
          座標を空のままにすると、保存時に住所から自動取得します。地図上の位置は下の緯度・経度で決まります。
        </Hint>
      )}
      <TwoCol>
        <Field>
          持ち主
          <input
            value={form.ownerName}
            onChange={(e) => set("ownerName", e.target.value)}
          />
        </Field>
        <Field>
          電話番号
          <input
            value={form.phoneNumber}
            onChange={(e) => set("phoneNumber", e.target.value)}
          />
        </Field>
      </TwoCol>
      <Field>
        状況
        <select
          value={form.status}
          onChange={(e) => set("status", e.target.value as PropertyStatus)}
        >
          <option value="vacant">空き</option>
          <option value="active">契約中</option>
          <option value="completed">契約完了</option>
        </select>
      </Field>
      <TwoCol>
        <Field>
          緯度 (latitude)
          <input
            type="number"
            step="0.0001"
            value={form.latitude}
            onChange={(e) => {
              set("latitude", Number(e.target.value));
              setCoordsSet(true);
            }}
          />
        </Field>
        <Field>
          経度 (longitude)
          <input
            type="number"
            step="0.0001"
            value={form.longitude}
            onChange={(e) => {
              set("longitude", Number(e.target.value));
              setCoordsSet(true);
            }}
          />
        </Field>
      </TwoCol>
      <Submit type="submit" disabled={busy}>
        {busy ? "送信中…" : submitLabel}
      </Submit>
    </Form>
  );
}
