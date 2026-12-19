/**
 * WalletManagementAPI (walletAPI)
 *
 * Responsibility: HTTP transport layer between the frontend and the PetChain
 * backend /wallets endpoints. Handles only server-side wallet registration
 * metadata — it never transmits or stores secret keys.
 */

import axios from 'axios';
import type { AxiosInstance } from 'axios';

import { getApiBaseUrl } from './apiBaseUrl';
import type { BackupData } from '../../types/wallet';
import { attachCorrelationInterceptor } from './correlationInterceptor';
import { attachAxiosAuthInterceptor } from './axiosAuth';

/** Server-side wallet registration record returned by the backend. */
export interface ServerWallet {
  id: string;
  userId: string;
  publicKey: string;
  label: string;
  network: string;
  type: 'standard' | 'multisig';
  createdAt: string;
}

/** On-chain transaction record as returned by the backend proxy. */
export interface WalletTransactionRecord {
  id: string;
  hash: string;
  type: string;
  status: 'pending' | 'confirmed' | 'failed';
  amount?: string;
  asset?: string;
  destination?: string;
  fee: string;
  timestamp: string;
  ledger?: number;
}

class WalletManagementAPI {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: `${getApiBaseUrl()}/wallets`,
      withCredentials: true,
    });

    attachAxiosAuthInterceptor(this.api, {
      getAccessToken: () => {
        if (typeof window === 'undefined') return null;
        const legacy = localStorage.getItem('authToken');
        if (legacy) return legacy;
        try {
          const stored = localStorage.getItem('auth_tokens');
          const parsed = stored ? JSON.parse(stored) : null;
          return parsed?.accessToken ?? null;
        } catch {
          return null;
        }
      },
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
        localStorage.removeItem('auth_tokens');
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

    attachCorrelationInterceptor(this.api);
  }

  async registerWallet(publicKey: string, label: string, network: string): Promise<ServerWallet> {
    const response = await this.api.post('/', { publicKey, label, network });
    return response.data;
  }

  async updateWallet(id: string, label: string): Promise<ServerWallet> {
    const response = await this.api.patch(`/${id}`, { label });
    return response.data;
  }

  async deleteWallet(id: string): Promise<void> {
    await this.api.delete(`/${id}`);
  }

  async storeBackup(walletId: string, backup: BackupData): Promise<void> {
    await this.api.post(`/${walletId}/backup`, backup);
  }

  async getBackup(walletId: string): Promise<BackupData> {
    const response = await this.api.get(`/${walletId}/backup`);
    return response.data;
  }

  async getTransactions(walletId: string): Promise<WalletTransactionRecord[]> {
    const response = await this.api.get(`/${walletId}/transactions`);
    return response.data;
  }
}

export const walletAPI = new WalletManagementAPI();
