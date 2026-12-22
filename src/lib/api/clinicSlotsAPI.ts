import axios, { AxiosInstance } from 'axios';

import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

export type ClinicAppointmentType = 'CHECKUP' | 'VACCINATION' | 'GROOMING' | 'EMERGENCY' | 'SURGERY_CONSULT' | 'OTHER';
export type SlotBlockReason = 'holiday' | 'training' | 'surgery' | 'other';

export interface SlotWindow {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface VetSlotTemplate extends SlotWindow {
  id: string;
  vetClinicId: string;
  vetId: string;
  vetName: string;
}

export interface SlotBlock {
  id: string;
  vetId: string | null;
  startsAt: string;
  endsAt: string;
  reason: SlotBlockReason;
  note: string | null;
}

export interface VetOccupancy {
  vetId: string;
  vetName: string;
  days: Array<{ date: string; availableMinutes: number; bookedMinutes: number; occupancy: number }>;
  totalAvailableMinutes: number;
  totalBookedMinutes: number;
  occupancy: number;
}

/** Clinic appointment slot management (#1655). */
class ClinicSlotsAPI {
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
    return `/${encodeURIComponent(clinicId)}/slots`;
  }

  async templates(clinicId: string): Promise<VetSlotTemplate[]> {
    const { data } = await this.api.get(`${this.base(clinicId)}/templates`);
    return Array.isArray(data) ? data : [];
  }

  async setTemplate(clinicId: string, vetId: string, vetName: string, windows: SlotWindow[]): Promise<VetSlotTemplate[]> {
    const { data } = await this.api.put(`${this.base(clinicId)}/templates/${encodeURIComponent(vetId)}`, { vetName, windows });
    return data;
  }

  async blocks(clinicId: string): Promise<SlotBlock[]> {
    const { data } = await this.api.get(`${this.base(clinicId)}/blocks`);
    return Array.isArray(data) ? data : [];
  }

  async createBlock(
    clinicId: string,
    block: { vetId?: string; startsAt: string; endsAt: string; reason: SlotBlockReason; note?: string },
  ): Promise<SlotBlock> {
    const { data } = await this.api.post(`${this.base(clinicId)}/blocks`, block);
    return data;
  }

  async removeBlock(clinicId: string, blockId: string): Promise<void> {
    await this.api.delete(`${this.base(clinicId)}/blocks/${encodeURIComponent(blockId)}`);
  }

  async durations(clinicId: string): Promise<Record<ClinicAppointmentType, number>> {
    const { data } = await this.api.get(`${this.base(clinicId)}/durations`);
    return data;
  }

  async setDurations(
    clinicId: string,
    durations: Array<{ appointmentType: ClinicAppointmentType; durationMinutes: number }>,
  ): Promise<Record<ClinicAppointmentType, number>> {
    const { data } = await this.api.put(`${this.base(clinicId)}/durations`, { durations });
    return data;
  }

  async occupancy(clinicId: string, weekStart: string): Promise<VetOccupancy[]> {
    const { data } = await this.api.get(`${this.base(clinicId)}/occupancy`, { params: { weekStart } });
    return Array.isArray(data) ? data : [];
  }
}

export const clinicSlotsAPI = new ClinicSlotsAPI();
