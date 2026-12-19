import { apiClient } from './client';

export interface HouseholdMember {
  id: string;
  name: string;
  email?: string;
  role?: string;
}

export interface HouseholdPet {
  id: string;
  name: string;
  species?: string;
}

export interface HouseholdCareAgendaEvent {
  id: string;
  petId: string;
  petName: string;
  title: string;
  description?: string;
  dueAt: string;
  completedAt?: string | null;
  assignedToId?: string | null;
  assignedToName?: string | null;
  taskType?: string;
}

export interface HouseholdCareAgendaFilters {
  petId?: string;
  memberId?: string;
  from?: string;
  to?: string;
}

export interface HouseholdCareAgendaResponse {
  householdId: string;
  events: HouseholdCareAgendaEvent[];
  pets: HouseholdPet[];
  members: HouseholdMember[];
}

function buildQuery(filters: HouseholdCareAgendaFilters = {}): string {
  const params = new URLSearchParams();
  if (filters.petId) params.set('petId', filters.petId);
  if (filters.memberId) params.set('memberId', filters.memberId);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/**
 * Fetch the household-wide care agenda: upcoming care tasks across all pets
 * in the household, including tasks delegated to other household members.
 */
export async function getHouseholdCareAgenda(
  householdId: string,
  filters: HouseholdCareAgendaFilters = {},
): Promise<HouseholdCareAgendaResponse> {
  const response = await apiClient.get<HouseholdCareAgendaResponse>(
    `/households/${householdId}/care-agenda${buildQuery(filters)}`,
  );
  return response.data;
}
