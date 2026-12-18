import { apiClient } from './client';

export interface LostPetReport {
  id: string;
  petId: string;
  petName?: string;
  lastSeenLocation: {
    latitude: number;
    longitude: number;
    address?: string;
  };
  lastSeenAt: string;
  distinguishingFeatures: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  alertRadiusKm: number;
  status: 'active' | 'found' | 'closed';
  createdAt: string;
  updatedAt?: string;
  foundAt?: string;
}

export interface CreateLostPetReportInput {
  petId: string;
  lastSeenLocation: {
    latitude: number;
    longitude: number;
    address?: string;
  };
  lastSeenAt: string;
  distinguishingFeatures: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  alertRadiusKm?: number;
}

export interface LostPetAlertResult {
  report: LostPetReport;
  notifiedCount: number;
}

export interface LostPetMapLayer {
  reports: LostPetReport[];
  radiusKm: number;
}

const DEFAULT_ALERT_RADIUS_KM = 10;

export async function createLostPetReport(
  input: CreateLostPetReportInput
): Promise<LostPetAlertResult> {
  const payload = {
    ...input,
    alertRadiusKm: input.alertRadiusKm ?? DEFAULT_ALERT_RADIUS_KM,
  };
  const { data } = await apiClient.post<LostPetAlertResult>('/lost-pets/reports', payload);
  return data;
}

export async function getLostPetReports(params?: {
  status?: LostPetReport['status'];
  petId?: string;
}): Promise<LostPetReport[]> {
  const { data } = await apiClient.get<LostPetReport[]>('/lost-pets/reports', { params });
  return data;
}

export async function getLostPetReport(reportId: string): Promise<LostPetReport> {
  const { data } = await apiClient.get<LostPetReport>(`/lost-pets/reports/${reportId}`);
  return data;
}

export async function markLostPetAsFound(reportId: string): Promise<LostPetReport> {
  const { data } = await apiClient.post<LostPetReport>(
    `/lost-pets/reports/${reportId}/found`
  );
  return data;
}

export async function getLostPetMapLayer(params?: {
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
}): Promise<LostPetMapLayer> {
  const { data } = await apiClient.get<LostPetMapLayer>('/lost-pets/map-layer', { params });
  return data;
}

export async function subscribeToLostPetAlerts(input: {
  latitude: number;
  longitude: number;
  radiusKm?: number;
  pushToken?: string;
}): Promise<{ subscribed: boolean; radiusKm: number }> {
  const payload = {
    ...input,
    radiusKm: input.radiusKm ?? DEFAULT_ALERT_RADIUS_KM,
  };
  const { data } = await apiClient.post<{ subscribed: boolean; radiusKm: number }>(
    '/lost-pets/alerts/subscribe',
    payload
  );
  return data;
}
