import axios, { AxiosInstance } from 'axios';

import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

export interface TelemedicineVet {
  id: string;
  vetName: string;
  clinicName: string;
  specializations: string[];
}

export interface TelemedicineSlot {
  start: string;
  end: string;
}

export interface TelemedicineWindow {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotMinutes?: number;
}

export interface MyTelemedicineAvailability {
  vetId: string;
  offersTelemedicine: boolean;
  slots: TelemedicineWindow[];
}

export type VideoConsultationStatus = 'scheduled' | 'completed' | 'cancelled';

export interface VideoConsultation {
  id: string;
  petId: string;
  ownerId: string;
  vetId: string;
  scheduledAt: string;
  durationMinutes: number;
  status: VideoConsultationStatus;
  reason: string | null;
  videoUrl: string;
  linkSentAt: string | null;
  notes: string | null;
  medicalRecordId: string | null;
}

/** Telemedicine / video consultation API (#1646). */
class TelemedicineAPI {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({ baseURL: `${getApiBaseUrl()}/telemedicine`, withCredentials: true });
    this.api.interceptors.request.use((config) => {
      const token = localStorage.getItem('authToken');
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });
    attachCorrelationInterceptor(this.api);
    attachAuthRefreshInterceptor(this.api);
  }

  async listVets(): Promise<TelemedicineVet[]> {
    const { data } = await this.api.get('/vets');
    return Array.isArray(data) ? data : [];
  }

  /** `date` is a UTC calendar day, YYYY-MM-DD. */
  async getSlots(vetId: string, date: string): Promise<TelemedicineSlot[]> {
    const { data } = await this.api.get(`/vets/${encodeURIComponent(vetId)}/slots`, { params: { date } });
    return Array.isArray(data) ? data : [];
  }

  async book(input: { petId: string; vetId: string; scheduledAt: string; reason?: string }): Promise<VideoConsultation> {
    const { data } = await this.api.post('/consultations', input);
    return data;
  }

  async listMine(): Promise<VideoConsultation[]> {
    const { data } = await this.api.get('/consultations');
    return Array.isArray(data) ? data : [];
  }

  async cancel(id: string): Promise<VideoConsultation> {
    const { data } = await this.api.post(`/consultations/${encodeURIComponent(id)}/cancel`);
    return data;
  }

  async addNotes(
    id: string,
    notes: { diagnosis: string; treatment: string; notes?: string },
  ): Promise<{ medicalRecordId: string }> {
    const { data } = await this.api.post(`/consultations/${encodeURIComponent(id)}/notes`, notes);
    return data;
  }

  async getMyAvailability(): Promise<MyTelemedicineAvailability> {
    const { data } = await this.api.get('/availability/me');
    return data;
  }

  async setMyAvailability(input: { offersTelemedicine: boolean; slots?: TelemedicineWindow[] }): Promise<MyTelemedicineAvailability> {
    const { data } = await this.api.put('/availability/me', input);
    return data;
  }
}

export const telemedicineAPI = new TelemedicineAPI();
