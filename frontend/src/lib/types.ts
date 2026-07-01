// バックエンド（grpc-gateway 経由のJSON）とフロントで扱う型の定義。

export type PropertyStatus = "vacant" | "active" | "completed";

export interface Property {
  id: string;
  name: string;
  address: string;
  ownerName: string;
  phoneNumber: string;
  status: PropertyStatus;
  latitude: number;
  longitude: number;
  likeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Like {
  propertyId: string;
  userId: string;
  createdAt: string;
}

export interface MapBounds {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

export interface ListPropertiesParams {
  status?: PropertyStatus;
  keyword?: string;
  bounds?: MapBounds;
}

// realtime-service から SSE で届くイベント（protojson 形式）。
export interface PropertyEvent {
  type: "EVENT_TYPE_LIKE" | "EVENT_TYPE_VIEW_COUNT" | "EVENT_TYPE_UNSPECIFIED";
  propertyId: string;
  likeCount?: string | number;
  viewCount?: string | number;
  occurredAt?: string;
}

export const STATUS_LABEL: Record<PropertyStatus, string> = {
  vacant: "空き",
  active: "契約中",
  completed: "契約完了",
};

export const STATUS_COLOR: Record<PropertyStatus, string> = {
  vacant: "#2e7d32",
  active: "#ed6c02",
  completed: "#757575",
};
