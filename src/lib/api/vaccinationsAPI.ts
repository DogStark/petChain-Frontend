import axios from 'axios';

import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAxiosAuthInterceptor } from './axiosAuth';

export interface VaccinationRecord {
  id: string;
  petId: string;
  vaccineName: string;
  administeredDate: string;
  nextDueDate?: string | null;
  veterinarianName?: string | null;
}

export interface CreateVaccinationRecord {
  petId: string;
  vaccineName: string;
  administeredDate: string;
}

export type ReminderChannel = 'push' | 'email' | 'sms';

export interface VaccinationReminderInput {
  petId: string;
  vaccinationId: string;
  reminderDate: string;
  channel: ReminderChannel;
}

export interface VaccinationReminder extends VaccinationReminderInput {
  id: string;
  createdAt: string;
}

const api = axios.create({
  baseURL: `${getApiBaseUrl()}/vaccinations`,
  withCredentials: true,
});

attachAxiosAuthInterceptor(api, {
  getAccessToken: () => (typeof window !== 'undefined' ? localStorage.getItem('authToken') : null),
  refreshAccessToken: async () => {
    if (typeof window === 'undefined') return null;
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) return null;
    const res = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as
      | { accessToken?: string; refreshToken?: string; tokens?: { accessToken?: string; refreshToken?: string } }
      | null;
    const accessToken = data?.accessToken ?? data?.tokens?.accessToken ?? null;
    const nextRefresh = data?.refreshToken ?? data?.tokens?.refreshToken;
    if (accessToken) localStorage.setItem('authToken', accessToken);
    if (nextRefresh) localStorage.setItem('refreshToken', nextRefresh);
    return accessToken;
  },
  onLogout: (message) => {
    if (typeof window === 'undefined') return;
    localStorage.removeItem('authToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    window.dispatchEvent(new CustomEvent('auth:logout', { detail: { message } }));
    if (window.location.pathname !== '/login') {
      const url = new URL('/login', window.location.origin);
      url.searchParams.set('reason', 'session_expired');
      url.searchParams.set('message', message);
      window.location.assign(url.toString());
    }
  },
});

attachCorrelationInterceptor(api);

export const vaccinationsAPI = {
  async getByPetId(petId: string): Promise<VaccinationRecord[]> {
    const response = await api.get<VaccinationRecord[]>(`/pet/${petId}`);
    return response.data;
  },

  async create(data: CreateVaccinationRecord): Promise<VaccinationRecord> {
    const response = await api.post<VaccinationRecord>('', data);
    return response.data;
  },

  async createReminder(data: VaccinationReminderInput): Promise<VaccinationReminder> {
    const response = await api.post<VaccinationReminder>('/reminders', data);
    return response.data;
  },
};
