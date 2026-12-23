import axios from 'axios';
import { getApiBaseUrl } from './apiBaseUrl';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

export type WeightEntryUnit = 'kg' | 'lbs';

export interface WeightGraphPoint {
  /** ISO date (YYYY-MM-DD) of the measurement. */
  date: string;
  weight: number;
  /** Unit the value was recorded in (not necessarily the display unit). */
  unit: WeightEntryUnit;
}

export interface WeightHistory {
  totalEntries: number;
  graphData: WeightGraphPoint[];
}

const api = axios.create({
  baseURL: `${getApiBaseUrl()}/pets`,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Refresh an expired access token once and replay the request (#1643).
attachAuthRefreshInterceptor(api);

export const weightAPI = {
  /** Chronological (oldest first) weight history for a pet. */
  async getHistory(petId: string): Promise<WeightHistory> {
    const { data } = await api.get<WeightHistory>(
      `/${encodeURIComponent(petId)}/weight`,
    );
    return data;
  },
};
