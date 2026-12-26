import axios, { AxiosInstance } from 'axios';

import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

export const CLINIC_WEBHOOK_EVENTS = [
  'appointment.created',
  'appointment.cancelled',
  'medical_record.created',
  'pet.shared',
] as const;
export type ClinicWebhookEvent = (typeof CLINIC_WEBHOOK_EVENTS)[number];

export interface ClinicWebhook {
  id: string;
  vetClinicId: string;
  url: string;
  events: ClinicWebhookEvent[];
  isActive: boolean;
  createdAt: string;
}

export interface CreatedClinicWebhook extends ClinicWebhook {
  /** HMAC-SHA256 signing secret, only returned once. */
  secret: string;
}

export interface ClinicWebhookDelivery {
  id: string;
  webhookId: string;
  event: ClinicWebhookEvent;
  status: 'pending' | 'success' | 'failed';
  attempts: number;
  responseCode: number | null;
  error: string | null;
  createdAt: string;
  lastAttemptAt: string | null;
  deliveredAt: string | null;
}

/** Clinic integration webhooks (#1648). */
class ClinicWebhooksAPI {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({ baseURL: `${getApiBaseUrl()}/vet-clinics`, withCredentials: true });
    this.api.interceptors.request.use((config) => {
      const token = localStorage.getItem('authToken');
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });
    attachCorrelationInterceptor(this.api);
    attachAuthRefreshInterceptor(this.api);
  }

  private base(clinicId: string) {
    return `/${encodeURIComponent(clinicId)}/webhooks`;
  }

  async list(clinicId: string): Promise<ClinicWebhook[]> {
    const { data } = await this.api.get(this.base(clinicId));
    return Array.isArray(data) ? data : [];
  }

  async register(clinicId: string, input: { url: string; events: ClinicWebhookEvent[] }): Promise<CreatedClinicWebhook> {
    const { data } = await this.api.post(this.base(clinicId), input);
    return data;
  }

  async update(clinicId: string, id: string, input: Partial<Pick<ClinicWebhook, 'url' | 'events' | 'isActive'>>): Promise<ClinicWebhook> {
    const { data } = await this.api.patch(`${this.base(clinicId)}/${encodeURIComponent(id)}`, input);
    return data;
  }

  async remove(clinicId: string, id: string): Promise<void> {
    await this.api.delete(`${this.base(clinicId)}/${encodeURIComponent(id)}`);
  }

  async deliveries(clinicId: string, webhookId?: string): Promise<ClinicWebhookDelivery[]> {
    const { data } = await this.api.get(`${this.base(clinicId)}/deliveries`, { params: webhookId ? { webhookId } : undefined });
    return Array.isArray(data) ? data : [];
  }
}

export const clinicWebhooksAPI = new ClinicWebhooksAPI();
