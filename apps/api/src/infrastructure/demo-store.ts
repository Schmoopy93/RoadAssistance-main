import type { Coordinates } from "@pomoc-na-putu/shared";

export type RequestStatus = "broadcast" | "accepted" | "in_progress" | "completed" | "cancelled";

export interface RoadsideRequest {
  id: string;
  customerId: string;
  category: string;
  description?: string;
  location: Coordinates;
  status: RequestStatus;
  quoteAmount: number;
  currency: "RSD";
  etaMinutes: number;
  providerId?: string;
  pin: string;
  paymentReservationId?: string;
  createdAt: string;
}

export interface ProviderProfile {
  id: string;
  name: string;
  type: "roadside-helper" | "professional";
  verificationStatus: "pending" | "verified" | "rejected";
  ratingAverage: number;
  latitude: number;
  longitude: number;
  serviceRadiusKm: number;
  available: boolean;
}

export const roadsideRequests = new Map<string, RoadsideRequest>();

export const paymentReservations = new Map<
  string,
  { id: string; requestId: string; status: "authorized" | "captured" | "cancelled"; amount: number }
>();

export const ratings = new Map<string, { id: string; requestId: string; score: number; comment?: string }>();

export const providers = new Map<string, ProviderProfile>([
  ["provider-1", { id: "provider-1", name: "Marko Pomoć", type: "roadside-helper", verificationStatus: "verified", ratingAverage: 4.8, latitude: 44.8176, longitude: 20.4633, serviceRadiusKm: 15, available: true }],
  ["provider-2", { id: "provider-2", name: "AutoMaster", type: "professional", verificationStatus: "verified", ratingAverage: 4.6, latitude: 44.8125, longitude: 20.4759, serviceRadiusKm: 25, available: true }],
  ["provider-3", { id: "provider-3", name: "Nov Pomoćnik", type: "roadside-helper", verificationStatus: "pending", ratingAverage: 0, latitude: 44.8200, longitude: 20.4600, serviceRadiusKm: 10, available: true }]
]);
