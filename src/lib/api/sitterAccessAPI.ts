import axios, { AxiosInstance } from 'axios';

import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

export interface SitterFeedingEntry {
  /** 24-hour "HH:mm". */
  time: string;
  food: string;
  amount?: string;
  notes?: string;
}

export interface SitterEmergencyContact {
  name: string;
  phone: string;
  relationship?: string;
}

export interface SitterVetDetails {
  clinicName: string;
  phone: string;
  address?: string;
  notes?: string;
}

export interface CreateSitterAccessInput {
  /** ISO 8601 date-time the link stops working. */
  expiresAt: string;
  sitterName?: string;
  careInstructions?: string;
  feedingSchedule?: SitterFeedingEntry[];
  emergencyContacts?: SitterEmergencyContact[];
  vetDetails?: SitterVetDetails;
}

export type SitterAccessStatus = 'active' | 'expired' | 'revoked';

export interface SitterAccessLink {
  id: string;
  petId: string;
  sitterName: string | null;
  expiresAt: string;
  revokedAt: string | null;
  status: SitterAccessStatus;
  viewCount: number;
  lastViewedAt: string | null;
  createdAt: string;
}

export interface CreatedSitterAccessLink extends SitterAccessLink {
  /** Raw token; only returned once, when the link is created. */
  token: string;
}

export interface SitterAccessEvent {
  id: string;
  viewedAt: string;
  userAgent: string | null;
}

export interface SitterCareView {
  petName: string;
  species: string;
  sitterName: string | null;
  careInstructions: string | null;
  feedingSchedule: SitterFeedingEntry[];
  emergencyContacts: SitterEmergencyContact[];
  vetDetails: SitterVetDetails | null;
  expiresAt: string;
}

/** Public URL a sitter opens; no PetChain account needed. */
export function buildSitterAccessUrl(token: string, origin?: string): string {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/sitter/${encodeURIComponent(token)}`;
}

/** Sitter / temporary caregiver access links (#1641). */
class SitterAccessAPI {
  private owner: AxiosInstance;
  private publicApi: AxiosInstance;

  constructor() {
    this.owner = axios.create({ baseURL: getApiBaseUrl(), withCredentials: true });
    this.owner.interceptors.request.use((config) => {
      const token = localStorage.getItem('authToken');
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });
    attachCorrelationInterceptor(this.owner);
    attachAuthRefreshInterceptor(this.owner);

    // Sitters are not signed in: never attach or refresh an owner session.
    this.publicApi = axios.create({ baseURL: getApiBaseUrl() });
    attachCorrelationInterceptor(this.publicApi);
  }

  async create(petId: string, input: CreateSitterAccessInput): Promise<CreatedSitterAccessLink> {
    const { data } = await this.owner.post(`/pets/${encodeURIComponent(petId)}/sitter-access`, input);
    return data;
  }

  async list(petId: string): Promise<SitterAccessLink[]> {
    const { data } = await this.owner.get(`/pets/${encodeURIComponent(petId)}/sitter-access`);
    return Array.isArray(data) ? data : [];
  }

  async revoke(petId: string, linkId: string): Promise<SitterAccessLink> {
    const { data } = await this.owner.delete(
      `/pets/${encodeURIComponent(petId)}/sitter-access/${encodeURIComponent(linkId)}`,
    );
    return data;
  }

  async listEvents(petId: string, linkId: string): Promise<SitterAccessEvent[]> {
    const { data } = await this.owner.get(
      `/pets/${encodeURIComponent(petId)}/sitter-access/${encodeURIComponent(linkId)}/events`,
    );
    return Array.isArray(data) ? data : [];
  }

  async view(token: string): Promise<SitterCareView> {
    const { data } = await this.publicApi.get(`/sitter-access/${encodeURIComponent(token)}`);
    return data;
  }
}

export const sitterAccessAPI = new SitterAccessAPI();
