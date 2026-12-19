import axios, { AxiosInstance } from 'axios';
import { getApiBaseUrl } from './apiBaseUrl';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAuthRefreshInterceptor } from './tokenRefresh';
import { parseBlobError } from './errorUtils';

async function parseUserBlobError(error: import('axios').AxiosError<unknown>): Promise<never> {
  return parseBlobError(error);
}

const API_BASE_URL = getApiBaseUrl();

export type OnboardingStepId =
  | 'welcome'
  | 'profile_setup'
  | 'add_pet'
  | 'notifications'
  | 'explore';

export const ONBOARDING_STEP_IDS: OnboardingStepId[] = [
  'welcome',
  'profile_setup',
  'add_pet',
  'notifications',
  'explore',
];

export interface OnboardingStep {
  id: OnboardingStepId;
  title: string;
  completed: boolean;
  skipped: boolean;
  completedAt?: string;
}

export interface OnboardingStatus {
  userId: string;
  isCompleted: boolean;
  isSkipped: boolean;
  currentStep: OnboardingStepId;
  completedSteps: OnboardingStepId[];
  skippedSteps: OnboardingStepId[];
  progressPercent: number;
  steps: OnboardingStep[];
  startedAt: string;
  completedAt?: string;
}

export interface OnboardingAnalytics {
  totalStarted: number;
  totalCompleted: number;
  totalSkipped: number;
  completionRate: number;
  averageTimeToCompleteMs: number;
  stepDropoffRates: Partial<Record<OnboardingStepId, number>>;
  mostSkippedStep?: OnboardingStepId;
}

export interface UpdateUserProfileDto {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  dateOfBirth?: string;
  address?: string;
  city?: string;
  country?: string;
}

export interface UpdateUserPreferencesDto {
  emailNotifications?: boolean;
  smsNotifications?: boolean;
  smsEmergencyAlerts?: boolean;
  smsReminderAlerts?: boolean;
  pushNotifications?: boolean;
  dataShareConsent?: boolean;
  profilePublic?: boolean;
  preferredLanguage?: string;
  timezone?: string;
  marketingEmails?: boolean;
  activityEmails?: boolean;
  privacySettings?: {
    showEmail?: boolean;
    showPhone?: boolean;
    showActivity?: boolean;
  };
}

export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  avatarUrl?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  isVerified: boolean;
  dateOfBirth?: string;
  address?: string;
  city?: string;
  country?: string;
  createdAt: string;
  updatedAt: string;
  profileCompletion?: ProfileCompletionState;
}

export interface ProfileCompletionState {
  completionScore: number;
  isComplete: boolean;
  missingFields: string[];
}

type UserProfileEditableField =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'avatarUrl'
  | 'dateOfBirth'
  | 'address'
  | 'city'
  | 'country';

export type UserProfileData = {
  [Field in UserProfileEditableField]-?: NonNullable<UserProfile[Field]>;
};

export interface SessionLocation {
  city?: string;
  region?: string;
  country?: string;
}

export interface UserSession {
  id: string;
  userId: string;
  deviceId: string;
  deviceName?: string;
  ipAddress: string;
  userAgent: string;
  /** Approximate location derived server-side from the IP address, when available. */
  location?: SessionLocation;
  expiresAt: string;
  lastActivityAt?: string;
  isActive: boolean;
  /** True when this session corresponds to the browser making the current request.
   *  Populated server-side by comparing the session id embedded in the access token
   *  against each listed session, or derived client-side when the backend cannot provide it. */
  isCurrentSession: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  activityType: string;
  description?: string;
  ipAddress?: string;
  userAgent?: string;
  deviceId?: string;
  metadata?: Record<string, unknown>;
  isSuspicious: boolean;
  createdAt: string;
}

export interface DataExport {
  [key: string]: unknown;
}

class UserManagementAPI {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: `${API_BASE_URL}/users`,
      withCredentials: true,
    });

    // Add token to requests
    this.api.interceptors.request.use((config) => {
      const token = this.getAccessToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    attachCorrelationInterceptor(this.api);
    attachAuthRefreshInterceptor(this.api);

    this.api.interceptors.response.use((r) => r, parseUserBlobError);
  }

  private getAccessToken(): string | null {
    const legacyToken = localStorage.getItem('authToken');
    if (legacyToken) {
      return legacyToken;
    }

    const storedTokens = localStorage.getItem('auth_tokens');
    if (!storedTokens) {
      return null;
    }

    try {
      const parsed = JSON.parse(storedTokens);
      return parsed?.accessToken ?? null;
    } catch {
      return null;
    }
  }

  // Profile endpoints
  async getCurrentProfile(): Promise<UserProfile> {
    const response = await this.api.get('/me/profile');
    return response.data;
  }

  async getUserProfile(userId: string): Promise<UserProfile> {
    const response = await this.api.get(`/${userId}/profile`);
    return response.data;
  }

  async updateProfile(data: UpdateUserProfileDto): Promise<UserProfile> {
    const response = await this.api.patch('/me/profile', data);
    return response.data;
  }

  async updateAvatar(avatarUrl: string): Promise<UserProfile> {
    const response = await this.api.patch('/me/avatar', { avatarUrl });
    return response.data;
  }

  async uploadAvatar(file: File): Promise<{ avatarUrl: string; user: UserProfile }> {
    const formData = new FormData();
    formData.append('file', file);

    // hit new users/avatar route
    const uploadsApi = axios.create({
      baseURL: `${API_BASE_URL}/users`,
      withCredentials: true,
    });
    attachCorrelationInterceptor(uploadsApi);
    attachAuthRefreshInterceptor(uploadsApi);

    const token = this.getAccessToken();
    if (token) {
      uploadsApi.defaults.headers.common.Authorization = `Bearer ${token}`;
    }

    const response = await uploadsApi.post('/avatar', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  }

  async getProfileCompletion(): Promise<{
    completionScore: number;
    isComplete: boolean;
    missingFields: string[];
  }> {
    const response = await this.api.get('/me/profile-completion');
    return response.data;
  }

  // Preferences endpoints
  async getPreferences() {
    const response = await this.api.get('/me/preferences');
    return response.data;
  }

  async updatePreferences(data: UpdateUserPreferencesDto) {
    const response = await this.api.patch('/me/preferences', data);
    return response.data;
  }

  async getNotificationPreferences() {
    const response = await this.api.get('/me/preferences/notifications');
    return response.data;
  }

  async updateNotificationPreferences(settings: {
    emailNotifications?: boolean;
    smsNotifications?: boolean;
    smsEmergencyAlerts?: boolean;
    smsReminderAlerts?: boolean;
    pushNotifications?: boolean;
  }) {
    const response = await this.api.patch('/me/preferences/notifications', settings);
    return response.data;
  }

  async getSMSUsage(
    month?: number,
    year?: number
  ): Promise<{
    sent: number;
    delivered: number;
    failed: number;
    costCents: number;
    limitCents: number | null;
  }> {
    const params = new URLSearchParams();
    if (month != null) params.set('month', String(month));
    if (year != null) params.set('year', String(year));
    const url = `/sms/usage${params.toString() ? `?${params.toString()}` : ''}`;
    const response = await this.api.get(url);
    return response.data;
  }

  async getAdminSMSStats(
    month?: number,
    year?: number
  ): Promise<{
    global: {
      sent: number;
      delivered: number;
      failed: number;
      costCents: number;
      limitCents: number | null;
    };
    byUser: Array<{
      userId: string;
      sent: number;
      delivered: number;
      failed: number;
      costCents: number;
      limitCents: number | null;
    }>;
  }> {
    const params = new URLSearchParams();
    if (month != null) params.set('month', String(month));
    if (year != null) params.set('year', String(year));
    const url = `/sms/admin/stats${params.toString() ? `?${params.toString()}` : ''}`;
    const response = await this.api.get(url);
    return response.data;
  }

  async getAdminSMSDeliveryStats(
    startDate: string,
    endDate: string
  ): Promise<{
    range: { startDate: string; endDate: string };
    totals: { sent: number; delivered: number; failed: number; pending: number };
    trend: Array<{
      date: string;
      sent: number;
      delivered: number;
      failed: number;
      pending: number;
      deliveryRate: number;
    }>;
  }> {
    const params = new URLSearchParams();
    params.set('startDate', startDate);
    params.set('endDate', endDate);
    const response = await this.api.get(`/sms/admin/delivery-stats?${params.toString()}`);
    return response.data;
  }

  async getPrivacySettings() {
    const response = await this.api.get('/me/preferences/privacy');
    return response.data;
  }

  async updatePrivacySettings(settings: {
    showEmail?: boolean;
    showPhone?: boolean;
    showActivity?: boolean;
  }) {
    const response = await this.api.patch('/me/preferences/privacy', settings);
    return response.data;
  }

  // Session endpoints
  async getActiveSessions(): Promise<UserSession[]> {
    const response = await this.api.get('/me/sessions');
    return response.data;
  }

  async getAllSessions(): Promise<UserSession[]> {
    const response = await this.api.get<UserSession[]>('/me/sessions/all');
    const sessions: UserSession[] = response.data;

    // If the backend already populates isCurrentSession, use it as-is.
    // Otherwise, derive it client-side from the session id embedded in the access token.
    const alreadyFlagged = sessions.some((s) => s.isCurrentSession === true);
    if (!alreadyFlagged) {
      const currentSessionId = this.extractSessionIdFromToken();
      return sessions.map((s) => ({
        ...s,
        isCurrentSession: currentSessionId ? s.id === currentSessionId : false,
      }));
    }

    return sessions;
  }

  /** Decode the access token (without verifying signature) to extract the session id claim. */
  private extractSessionIdFromToken(): string | null {
    const token = this.getAccessToken();
    if (!token) return null;
    try {
      const payloadBase64 = token.split('.')[1];
      if (!payloadBase64) return null;
      const payload = JSON.parse(atob(payloadBase64.replace(/-/g, '+').replace(/_/g, '/')));
      // Common JWT claim names for session id
      return payload.sessionId ?? payload.session_id ?? payload.sid ?? null;
    } catch {
      return null;
    }
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.api.delete(`/me/sessions/${sessionId}`);
  }

  async revokeOtherSessions(currentSessionId: string): Promise<void> {
    await this.api.post('/me/sessions/revoke-others', {
      currentSessionId,
    });
  }

  // Activity endpoints
  async getActivity(
    limit: number = 50,
    offset: number = 0,
    actionType?: string
  ): Promise<ActivityLog[]> {
    const response = await this.api.get('/me/activity', {
      params: { limit, offset, ...(actionType ? { activityType: actionType } : {}) },
    });
    return response.data;
  }

  async getActivitySummary(): Promise<{
    totalLogins: number;
    lastActivity: string;
    suspiciousActivities: number;
  }> {
    const response = await this.api.get('/me/activity/summary');
    return response.data;
  }

  async getSuspiciousActivities(): Promise<ActivityLog[]> {
    const response = await this.api.get('/me/activity/suspicious');
    return response.data;
  }

  async exportActivityLogs(): Promise<Blob> {
    const response = await this.api.get('/me/activity/export', {
      responseType: 'blob',
    });
    return response.data;
  }

  // Account endpoints
  async deactivateAccount(password: string, totpToken?: string): Promise<void> {
    const body: { password: string; totpToken?: string } = { password };
    if (totpToken) {
      body.totpToken = totpToken;
    }
    await this.api.post('/me/deactivate', body);
  }

  async reactivateAccount(): Promise<void> {
    await this.api.post('/me/reactivate');
  }

  async deleteAccount(password: string, totpToken?: string): Promise<void> {
    const body: { password: string; totpToken?: string } = { password };
    if (totpToken) {
      body.totpToken = totpToken;
    }
    await this.api.delete('/me', { data: body });
  }

  async exportData(): Promise<DataExport> {
    const response = await this.api.get<DataExport>('/me/export');
    return response.data;
  }

  // Onboarding endpoints
  async getOnboardingStatus(): Promise<OnboardingStatus> {
    const response = await this.api.get('/me/onboarding');
    return response.data;
  }

  async completeOnboardingStep(stepId: OnboardingStepId): Promise<OnboardingStatus> {
    const response = await this.api.post(`/me/onboarding/steps/${stepId}/complete`);
    return response.data;
  }

  async skipOnboarding(): Promise<void> {
    await this.api.post('/me/onboarding/skip');
  }

  async getOnboardingAnalytics(): Promise<OnboardingAnalytics> {
    const response = await this.api.get('/me/onboarding/analytics');
    return response.data;
  }
}

export const userAPI = new UserManagementAPI();
