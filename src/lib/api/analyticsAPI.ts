import axios, { AxiosInstance } from 'axios';
import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';
import { parseBlobError } from './errorUtils';

async function parseAnalyticsBlobError(error: import('axios').AxiosError<unknown>): Promise<never> {
  return parseBlobError(error);
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface UserMetrics {
  totalUsers: number;
  activeUsers: number;
  newSignups: number;
  retentionRate: number;
}

export interface FeatureUsage {
  feature: string;
  users: number;
}

export interface EngagementTrendPoint {
  date: string;
  dau: number;
  wau: number;
}

export interface UserEngagement {
  trends: EngagementTrendPoint[];
  featureUsage: FeatureUsage[];
}

export interface PetRegistrationTrend {
  date: string;
  registrations: number;
  species: { dogs: number; cats: number; other: number };
}

export interface VaccinationCompliance {
  compliant: number;
  nonCompliant: number;
  overdue: number;
  upcoming: number;
  rate: number;
}

export interface VaccinationComplianceReport {
  summary: VaccinationCompliance & { totalPets?: number; overdueVaccines?: number };
  overdueVaccines: Array<{
    id: string;
    petId: string;
    petName: string;
    ownerName?: string;
    vaccineName: string;
    dueDate: string;
    daysOverdue: number;
    clinicId?: string;
  }>;
  filters?: { startDate?: string; endDate?: string; petId?: string; vaccineName?: string };
}

export interface AppointmentStats {
  total: number;
  completed: number;
  cancelled: number;
  upcoming: number;
  averagePerDay: number;
}

export interface GeographicDistribution {
  region: string;
  country: string;
  countryCode?: string;
  users: number;
  pets: number;
  vaccinations?: number;
  cases?: number;
}

export interface AnalyticsReport {
  userMetrics: UserMetrics;
  petTrends: PetRegistrationTrend[];
  vaccinationCompliance: VaccinationCompliance;
  appointmentStats: AppointmentStats;
  geoDistribution: GeographicDistribution[];
  generatedAt: string;
}

class AnalyticsAPI {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: `${getApiBaseUrl()}/analytics`,
      withCredentials: true,
    });

    attachCorrelationInterceptor(this.api);
    attachAuthRefreshInterceptor(this.api);

    attachAxiosAuthInterceptor(this.api, {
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
        const data = (await res.json().catch(() => null)) as any;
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

    this.api.interceptors.response.use((r) => r, parseAnalyticsBlobError);
  }

  async getUserMetrics(dateRange?: DateRange): Promise<UserMetrics> {
    const response = await this.api.get('/users', { params: dateRange });
    return response.data;
  }

  async getUserEngagement(dateRange?: DateRange): Promise<UserEngagement> {
    const response = await this.api.get('/engagement', { params: dateRange });
    return response.data;
  }

  async getPetRegistrationTrends(dateRange?: DateRange): Promise<PetRegistrationTrend[]> {
    const response = await this.api.get('/pets/trends', { params: dateRange });
    return response.data;
  }

  async getVaccinationCompliance(dateRange?: DateRange): Promise<VaccinationCompliance> {
    const response = await this.api.get('/vaccinations/compliance', { params: dateRange });
    return response.data;
  }

  async getVaccinationComplianceReport(params?: DateRange & { petId?: string; vaccineName?: string }): Promise<VaccinationComplianceReport> {
    const response = await this.api.get('/vaccinations/compliance/report', { params });
    return response.data;
  }

  async getAppointmentStats(dateRange?: DateRange): Promise<AppointmentStats> {
    const response = await this.api.get('/appointments/stats', { params: dateRange });
    return response.data;
  }

  async getGeographicDistribution(dateRange?: DateRange): Promise<GeographicDistribution[]> {
    const response = await this.api.get('/geographic', { params: dateRange });
    return response.data;
  }

  async getFullReport(dateRange?: DateRange): Promise<AnalyticsReport> {
    const response = await this.api.get('/report', { params: dateRange });
    return response.data;
  }

  async exportReport(format: 'csv' | 'json' | 'pdf', dateRange?: DateRange): Promise<Blob> {
    const response = await this.api.get('/export', {
      params: { format, ...dateRange },
      responseType: 'blob',
    });
    return response.data;
  }

  async exportVaccinationComplianceReport(format: 'csv' | 'pdf', params?: DateRange & { petId?: string; vaccineName?: string }): Promise<Blob> {
    const response = await this.api.get('/vaccinations/compliance/export', {
      params: { format, ...params },
      responseType: 'blob',
    });
    return response.data;
  }
}

export const analyticsAPI = new AnalyticsAPI();
