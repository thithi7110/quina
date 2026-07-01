// grpc-gateway（HTTP/JSON）への薄いクライアント。
// gateway は protojson 形式を返すため、enum文字列や int64(文字列) をフロント用に正規化する。

import {
  Like,
  ListPropertiesParams,
  Property,
  PropertyStatus,
} from "./types";

const GATEWAY_URL =
  process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://localhost:8080";

// enum 文字列 <-> 短縮形 の変換。
const STATUS_TO_ENUM: Record<PropertyStatus, string> = {
  vacant: "PROPERTY_STATUS_VACANT",
  active: "PROPERTY_STATUS_ACTIVE",
  completed: "PROPERTY_STATUS_COMPLETED",
};

function enumToStatus(v: unknown): PropertyStatus {
  switch (v) {
    case "PROPERTY_STATUS_ACTIVE":
      return "active";
    case "PROPERTY_STATUS_COMPLETED":
      return "completed";
    default:
      return "vacant";
  }
}

// protojson の Property を正規化する。
function normalizeProperty(raw: any): Property {
  return {
    id: raw.id ?? "",
    name: raw.name ?? "",
    address: raw.address ?? "",
    ownerName: raw.ownerName ?? "",
    phoneNumber: raw.phoneNumber ?? "",
    status: enumToStatus(raw.status),
    latitude: Number(raw.latitude ?? 0),
    longitude: Number(raw.longitude ?? 0),
    likeCount: Number(raw.likeCount ?? 0),
    createdAt: raw.createdAt ?? "",
    updatedAt: raw.updatedAt ?? "",
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GATEWAY_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API ${res.status}: ${body}`);
  }
  return (await res.json()) as T;
}

export interface PropertyInput {
  name: string;
  address: string;
  ownerName: string;
  phoneNumber: string;
  status: PropertyStatus;
  latitude: number;
  longitude: number;
}

export const api = {
  async listProperties(params: ListPropertiesParams = {}): Promise<Property[]> {
    const q = new URLSearchParams();
    if (params.status) q.set("status", STATUS_TO_ENUM[params.status]);
    if (params.keyword) q.set("keyword", params.keyword);
    if (params.bounds) {
      q.set("bounds.minLatitude", String(params.bounds.minLatitude));
      q.set("bounds.maxLatitude", String(params.bounds.maxLatitude));
      q.set("bounds.minLongitude", String(params.bounds.minLongitude));
      q.set("bounds.maxLongitude", String(params.bounds.maxLongitude));
    }
    const qs = q.toString();
    const data = await request<{ properties?: any[] }>(
      `/v1/properties${qs ? `?${qs}` : ""}`
    );
    return (data.properties ?? []).map(normalizeProperty);
  },

  async getProperty(id: string): Promise<Property> {
    const data = await request<{ property: any }>(`/v1/properties/${id}`);
    return normalizeProperty(data.property);
  },

  async createProperty(input: PropertyInput): Promise<Property> {
    const data = await request<{ property: any }>(`/v1/properties`, {
      method: "POST",
      body: JSON.stringify({ ...input, status: STATUS_TO_ENUM[input.status] }),
    });
    return normalizeProperty(data.property);
  },

  async updateProperty(id: string, input: PropertyInput): Promise<Property> {
    const data = await request<{ property: any }>(`/v1/properties/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...input, status: STATUS_TO_ENUM[input.status] }),
    });
    return normalizeProperty(data.property);
  },

  async deleteProperty(id: string): Promise<void> {
    await request(`/v1/properties/${id}`, { method: "DELETE" });
  },

  async toggleLike(
    propertyId: string,
    userId: string
  ): Promise<{ liked: boolean; likeCount: number }> {
    const data = await request<{ liked?: boolean; likeCount?: string }>(
      `/v1/properties/${propertyId}/likes/toggle`,
      { method: "POST", body: JSON.stringify({ userId }) }
    );
    return { liked: Boolean(data.liked), likeCount: Number(data.likeCount ?? 0) };
  },

  async listLikes(
    propertyId: string
  ): Promise<{ likes: Like[]; likeCount: number }> {
    const data = await request<{ likes?: Like[]; likeCount?: string }>(
      `/v1/properties/${propertyId}/likes`
    );
    return {
      likes: data.likes ?? [],
      likeCount: Number(data.likeCount ?? 0),
    };
  },
};
