import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";

import PropertyPopup from "./PropertyPopup";
import { MapBounds, Property, STATUS_COLOR } from "@/lib/types";

// 状況ごとに色分けしたピン（Leaflet既定アイコンのバンドル問題を避けるため divIcon を使う）。
function pinIcon(color: string, selected: boolean): L.DivIcon {
  const size = selected ? 26 : 18;
  return L.divIcon({
    className: "quina-pin",
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;
      background:${color};transform:rotate(-45deg);
      border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);
      ${selected ? "outline:3px solid rgba(37,99,235,.4);outline-offset:1px;" : ""}"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size],
  });
}

// 地図のドラッグ/ズーム終了時に現在の表示範囲を親へ通知する。
function BoundsWatcher({
  onBoundsChange,
}: {
  onBoundsChange?: (b: MapBounds) => void;
}) {
  useMapEvents({
    moveend: (e) => {
      if (!onBoundsChange) return;
      const b = e.target.getBounds();
      onBoundsChange({
        minLatitude: b.getSouth(),
        maxLatitude: b.getNorth(),
        minLongitude: b.getWest(),
        maxLongitude: b.getEast(),
      });
    },
  });
  return null;
}

// selectedId が変わったら、その物件を地図中央へ寄せてポップアップを開く。
function SelectionController({
  properties,
  selectedId,
  markerRefs,
}: {
  properties: Property[];
  selectedId?: string | null;
  markerRefs: React.MutableRefObject<Map<string, L.Marker>>;
}) {
  const map = useMap();
  useEffect(() => {
    if (!selectedId) return;
    const p = properties.find((x) => x.id === selectedId);
    if (!p) return;
    map.flyTo([p.latitude, p.longitude], Math.max(map.getZoom(), 15), {
      duration: 0.6,
    });
    const marker = markerRefs.current.get(selectedId);
    marker?.openPopup();
  }, [selectedId, properties, map, markerRefs]);
  return null;
}

export interface PropertyMapProps {
  properties: Property[];
  center?: [number, number];
  zoom?: number;
  height?: number;
  onBoundsChange?: (b: MapBounds) => void;
  // 選択中の物件（中央表示＆ポップアップを開く対象）。
  selectedId?: string | null;
  // ポップアップの開閉に合わせて親へ通知する。
  onOpen?: (id: string) => void;
  onClose?: (id: string) => void;
  // ポップアップ内に詳細（リアルタイム）を表示するか。false なら簡易表示。
  richPopup?: boolean;
}

export default function PropertyMap({
  properties,
  center = [35.6465, 139.705],
  zoom = 14,
  height = 420,
  onBoundsChange,
  selectedId,
  onOpen,
  onClose,
  richPopup = true,
}: PropertyMapProps) {
  const markerRefs = useRef<Map<string, L.Marker>>(new Map());

  const icons = useMemo(() => {
    // 選択状態でピンを強調するため、選択IDが変わるたびに作り直す。
    const make = (status: Property["status"]) => ({
      normal: pinIcon(STATUS_COLOR[status], false),
      selected: pinIcon(STATUS_COLOR[status], true),
    });
    return {
      vacant: make("vacant"),
      active: make("active"),
      completed: make("completed"),
    };
  }, []);

  return (
    <MapContainer
      center={center}
      zoom={zoom}
      style={{ height, width: "100%", borderRadius: 12 }}
      scrollWheelZoom
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <BoundsWatcher onBoundsChange={onBoundsChange} />
      <SelectionController
        properties={properties}
        selectedId={selectedId}
        markerRefs={markerRefs}
      />
      {properties
        .filter((p) => p.latitude !== 0 || p.longitude !== 0)
        .map((p) => {
          const selected = selectedId === p.id;
          return (
            <Marker
              key={p.id}
              position={[p.latitude, p.longitude]}
              icon={selected ? icons[p.status].selected : icons[p.status].normal}
              ref={(m) => {
                if (m) markerRefs.current.set(p.id, m);
                else markerRefs.current.delete(p.id);
              }}
              eventHandlers={{
                popupopen: () => onOpen?.(p.id),
                popupclose: () => onClose?.(p.id),
              }}
            >
              <Popup>
                {richPopup ? (
                  <PropertyPopup property={p} active={selected} />
                ) : (
                  <div>
                    <strong>{p.name}</strong>
                    <br />
                    {p.address}
                  </div>
                )}
              </Popup>
            </Marker>
          );
        })}
    </MapContainer>
  );
}
