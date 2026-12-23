import axios from 'axios';

import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';

export interface VetSummary {
  id: string;
  vetName: string;
}

const api = axios.create({
  baseURL: `${getApiBaseUrl()}/vets`,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('authToken');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

attachCorrelationInterceptor(api);

export const vetsAPI = {
  async getAll(): Promise<VetSummary[]> {
    const response = await api.get<VetSummary[]>('/');
    return response.data;
  },
};
