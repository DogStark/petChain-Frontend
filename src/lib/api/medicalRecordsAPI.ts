import axios, { AxiosInstance } from 'axios';
import { asPaginated, DEFAULT_PAGE_SIZE, fetchAllPages, type Paginated } from './pagination';
import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

export interface MedicalRecordSummary {
  id: string;
}

export interface CreateMedicalRecord {
  petId: string;
  vetId?: string;
  recordType: 'checkup';
  visitDate: string;
  diagnosis: string;
  treatment: string;
  notes?: string;
}

class MedicalRecordsAPI {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: `${getApiBaseUrl()}/medical-records`,
      withCredentials: true,
    });

    this.api.interceptors.request.use((config) => {
      const token = localStorage.getItem('authToken');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    attachCorrelationInterceptor(this.api);
    attachAuthRefreshInterceptor(this.api);
  }

  /** One page of a pet's records (#1653): default 20, max 100 per page. */
  async getPageByPetId(petId: string, page = 1, limit = DEFAULT_PAGE_SIZE): Promise<Paginated<MedicalRecordSummary>> {
    const response = await this.api.get('', { params: { petId, page, limit } });
    return asPaginated<MedicalRecordSummary>(response.data, page, limit);
  }

  /** Every record for a pet, fetched page by page. */
  async getByPetId(petId: string): Promise<MedicalRecordSummary[]> {
    return fetchAllPages((page, limit) => this.getPageByPetId(petId, page, limit));
  }

  async create(data: CreateMedicalRecord): Promise<MedicalRecordSummary> {
    const response = await this.api.post<MedicalRecordSummary>('', data);
    return response.data;
  }
}

export const medicalRecordsAPI = new MedicalRecordsAPI();
