import { apiClient } from './apiClient';

export interface BlockedUser {
  id: string;
  userId: string;
  blockedUserId: string;
  createdAt: string;
}

export type AbuseReportReason =
  | 'harassment'
  | 'spam'
  | 'fake_profile'
  | 'animal_abuse'
  | 'inappropriate_content'
  | 'other';

export interface AbuseReportPayload {
  reportedUserId: string;
  reason: AbuseReportReason;
  description: string;
  screenshot?: File | null;
  context?: 'profile' | 'shared_pet' | 'message' | 'other';
  contextId?: string;
}

export interface AbuseReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  reason: AbuseReportReason;
  description: string;
  screenshotUrl?: string | null;
  status: 'pending' | 'reviewing' | 'resolved' | 'dismissed';
  createdAt: string;
}

export const ABUSE_REPORT_REASONS: { value: AbuseReportReason; label: string }[] = [
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'spam', label: 'Spam or scam' },
  { value: 'fake_profile', label: 'Fake profile' },
  { value: 'animal_abuse', label: 'Animal abuse or neglect' },
  { value: 'inappropriate_content', label: 'Inappropriate content' },
  { value: 'other', label: 'Other' },
];

/**
 * Block a user. Blocked users cannot view or interact with the blocker's
 * pets or records.
 */
export async function blockUser(userId: string): Promise<BlockedUser> {
  const { data } = await apiClient.post<BlockedUser>('/blocking', {
    blockedUserId: userId,
  });
  return data;
}

export async function unblockUser(userId: string): Promise<void> {
  await apiClient.delete(`/blocking/${encodeURIComponent(userId)}`);
}

export async function getBlockedUsers(): Promise<BlockedUser[]> {
  const { data } = await apiClient.get<BlockedUser[]>('/blocking');
  return data;
}

export async function isUserBlocked(userId: string): Promise<boolean> {
  const { data } = await apiClient.get<{ blocked: boolean }>(
    `/blocking/status/${encodeURIComponent(userId)}`
  );
  return Boolean(data?.blocked);
}

/**
 * Submit an abuse report to the admin queue. Supports an optional screenshot
 * upload via multipart form data.
 */
export async function submitAbuseReport(
  payload: AbuseReportPayload
): Promise<AbuseReport> {
  const formData = new FormData();
  formData.append('reportedUserId', payload.reportedUserId);
  formData.append('reason', payload.reason);
  formData.append('description', payload.description);
  if (payload.context) {
    formData.append('context', payload.context);
  }
  if (payload.contextId) {
    formData.append('contextId', payload.contextId);
  }
  if (payload.screenshot) {
    formData.append('screenshot', payload.screenshot);
  }

  const { data } = await apiClient.post<AbuseReport>('/reports/abuse', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function getMyAbuseReports(): Promise<AbuseReport[]> {
  const { data } = await apiClient.get<AbuseReport[]>('/reports/abuse/mine');
  return data;
}
