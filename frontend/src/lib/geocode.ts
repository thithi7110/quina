// 住所 → 緯度経度 のジオコーディング。
//
// 国土地理院（GSI）の住所検索API を利用する。
//   - 無料・APIキー不要
//   - 日本の番地（○丁目○番○号）レベルまで対応
//   - CORS 許可済み（ブラウザから直接呼べる）
// 出典表示が望ましい: 「測量法に基づく国土地理院長承認」等。詳細は GSI の利用規約を参照。
//   https://msearch.gsi.go.jp/address-search/AddressSearch?q=<住所>

export interface GeoResult {
  lat: number;
  lng: number;
  displayName: string;
}

// GSI が返す GeoJSON フィーチャの最小型。coordinates は [経度, 緯度] の順。
interface GsiFeature {
  geometry: { coordinates: [number, number] };
  properties: { title: string };
}

export async function geocodeAddress(
  address: string
): Promise<GeoResult | null> {
  const q = address.trim();
  if (!q) return null;

  const url =
    "https://msearch.gsi.go.jp/address-search/AddressSearch?" +
    new URLSearchParams({ q }).toString();

  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return null;

  const data = (await res.json()) as GsiFeature[];
  if (!Array.isArray(data) || data.length === 0) return null;

  // 最も一致度の高い先頭要素を採用（GSIは一致度順に返す）。
  const [lng, lat] = data[0].geometry.coordinates;
  return {
    lat,
    lng,
    displayName: data[0].properties.title,
  };
}
