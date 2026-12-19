import axios, { AxiosInstance } from 'axios';
import { Pet, PetEmergencyInfo } from '@/types/pet';
import { getApiBaseUrl } from './apiBaseUrl';
import { projectEmergencyProfile } from '@/utils/emergencyProjection';
import { ApiError } from '../apiError';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PetShareSummary {
  id: string;
  petId: string;
  sharedWithUserId: string;
  canEdit: boolean;
  isActive: boolean;
  createdAt: string;
  sharedWithUser?: {
    firstName?: string;
    lastName?: string;
    email?: string;
  };
}

export interface Breed {
  id: string;
  name: string;
}

export interface PetRecord {
  id: string;
  name: string;
  species: string;
  breedId?: string | null;
  breed?: string | { id?: string; name: string } | null;
  gender: string;
  dateOfBirth: string;
  weight: number | null;
  color: string | null;
  microchipNumber: string | null;
  specialNeeds: string | null;
  photos?: Array<{
    id: string;
    photoUrl: string;
    thumbnailUrl: string;
    isPrimary: boolean;
  }>;
  createdAt?: string;
}

export interface PetUpsertPayload {
  name: string;
  species: string;
  breedId?: string;
  gender: string;
  dateOfBirth: string;
  weight: number | null;
  color: string | null;
  microchipNumber: string | null;
  specialNeeds: string | null;
}

class PetAPI {
  private api: AxiosInstance;
  private breedsApi: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: `${getApiBaseUrl()}/pets`,
      withCredentials: true,
    });
    this.breedsApi = axios.create({
      baseURL: getApiBaseUrl(),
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
    attachCorrelationInterceptor(this.breedsApi);
    attachAuthRefreshInterceptor(this.breedsApi);
  }

  async getBreeds(species: string, signal?: AbortSignal): Promise<Breed[]> {
    const response = await this.breedsApi.get<Breed[]>('/breeds', {
      params: { species: species.toUpperCase() },
      signal,
    });
    return response.data;
  }

  async createPet(pet: PetUpsertPayload): Promise<PetRecord> {
    const response = await this.api.post<PetRecord>('/', pet);
    return response.data;
  }

  async updatePet(petId: string, pet: PetUpsertPayload): Promise<PetRecord> {
    if (!UUID_RE.test(petId)) throw new ApiError('errors.validation.invalidId', 'Invalid petId');
    const response = await this.api.put<PetRecord>(`/${petId}`, pet);
    return response.data;
  }

  async getUserPets(): Promise<Pet[]> {
    const response = await this.api.get('/me');
    return response.data;
  }

  async getPetEmergencyInfo(petId: string): Promise<PetEmergencyInfo | null> {
    if (!UUID_RE.test(petId)) throw new ApiError('errors.validation.invalidId', 'Invalid petId');
    try {
      const response = await this.api.get(`/${petId}/emergency`);
      return response.data;
    } catch (error: unknown) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        // Owner hasn't configured emergency info yet — return null so callers
        // can show a "no info configured" state instead of fake data.
        return null;
      }
      throw error;
    }
  }

  /**
   * Fetches the projected emergency info for anonymous scanners,
   * containing only fields that the owner has explicitly set to public.
   */
  async getPetEmergencyInfoProjection(petId: string): Promise<PetEmergencyInfo | null> {
    if (!UUID_RE.test(petId)) throw new ApiError('errors.validation.invalidId', 'Invalid petId');
    try {
      // Best effort to call projection endpoint if available, fallback to client-side projection
      const response = await this.api.get(`/${petId}/emergency/projection`);
      return projectEmergencyProfile(response.data);
    } catch (error: unknown) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        // Fall back to getPetEmergencyInfo + client-side projection
        const full = await this.getPetEmergencyInfo(petId);
        return projectEmergencyProfile(full);
      }
      const full = await this.getPetEmergencyInfo(petId);
      return projectEmergencyProfile(full);
    }
  }

  async updatePetEmergencyInfo(petId: string, info: PetEmergencyInfo): Promise<PetEmergencyInfo> {
    if (!UUID_RE.test(petId)) throw new ApiError('errors.validation.invalidId', 'Invalid petId');
    const response = await this.api.put(`/${petId}/emergency`, info);
    return response.data;
  }

  async getPet(petId: string): Promise<Pet> {
    if (!UUID_RE.test(petId)) throw new ApiError('errors.validation.invalidId', 'Invalid petId');
    const response = await this.api.get(`/${petId}`);
    return response.data;
  }

  async getPetShares(petId: string): Promise<PetShareSummary[]> {
    if (!UUID_RE.test(petId)) throw new ApiError('errors.validation.invalidId', 'Invalid petId');
    const response = await this.api.get<PetShareSummary[]>(`/${petId}/shares`);
    return response.data;
  }
}

export const petAPI = new PetAPI();
