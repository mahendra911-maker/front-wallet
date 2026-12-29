import { ApiError, DEMO_USER_ID, mockApi } from './mockApi';
import type {
  ApiEnvelope,
  ChaosConfig,
  InvariantsReport,
  JournalEntry,
  RbfRequest,
  ReconcileRunResult,
  UserBalance,
  WithdrawalApplyRequest,
  WithdrawalApplyResponse,
  WithdrawalRecord,
} from './types';

export { ApiError, DEMO_USER_ID };

const DEFAULT_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const DEFAULT_USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

export interface ApiClientOptions {
  baseUrl?: string;
  useMock: boolean;
}

export function getInitialUseMock(): boolean {
  return DEFAULT_USE_MOCK;
}

export function getApiBaseUrl(): string {
  return DEFAULT_BASE_URL;
}

async function httpRequest<T>(
  path: string,
  options: RequestInit & { baseUrl?: string } = {}
): Promise<ApiEnvelope<T>> {
  const baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const url = `${baseUrl}${path}`;
  const start = performance.now();

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    throw new ApiError(
      err instanceof Error ? `Network error contacting ${baseUrl}: ${err.message}` : 'Network error',
      0,
      {},
      { code: 'NETWORK_ERROR', url },
      latencyMs
    );
  }

  const latencyMs = Math.round(performance.now() - start);
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }
  }

  if (!response.ok) {
    const message =
      (parsed && typeof parsed === 'object' && 'message' in parsed && typeof (parsed as { message: unknown }).message === 'string'
        ? (parsed as { message: string }).message
        : `HTTP ${response.status} ${response.statusText}`);
    throw new ApiError(message, response.status, headers, parsed, latencyMs);
  }

  return {
    data: parsed as T,
    status: response.status,
    headers,
    latencyMs,
  };
}

export function createApiClient(getOptions: () => ApiClientOptions) {
  return {
    async getBalances(userId = DEMO_USER_ID): Promise<ApiEnvelope<UserBalance[]>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.getBalances();
      return httpRequest<UserBalance[]>(`/api/accounts/${encodeURIComponent(userId)}/balances`, {
        baseUrl: opts.baseUrl,
      });
    },

    async listWithdrawals(): Promise<ApiEnvelope<WithdrawalRecord[]>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.listWithdrawals();
      return httpRequest<WithdrawalRecord[]>('/api/withdrawals', {
        baseUrl: opts.baseUrl,
      });
    },

    async applyWithdrawal(
      payload: WithdrawalApplyRequest,
      idempotencyKey: string
    ): Promise<ApiEnvelope<WithdrawalApplyResponse>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.applyWithdrawal(payload, idempotencyKey);
      const env = await httpRequest<WithdrawalRecord | WithdrawalApplyResponse>(
        '/sapi/v1/capital/withdraw/apply',
        {
          method: 'POST',
          baseUrl: opts.baseUrl,
          headers: {
            'X-Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(payload),
        }
      );
      const replayed = env.headers['x-idempotent-replay'] === 'true';
      const data: WithdrawalApplyResponse =
        env.data && typeof env.data === 'object' && 'withdrawal' in env.data
          ? (env.data as WithdrawalApplyResponse)
          : { withdrawal: env.data as WithdrawalRecord, replayed };
      return { ...env, data };
    },

    async approveWithdrawal(withdrawalId: string): Promise<ApiEnvelope<WithdrawalRecord>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.approveWithdrawal(withdrawalId);
      return httpRequest<WithdrawalRecord>(`/api/ops/withdrawals/${encodeURIComponent(withdrawalId)}/approve`, {
        method: 'POST',
        baseUrl: opts.baseUrl,
      });
    },

    async rejectWithdrawal(withdrawalId: string, reason?: string): Promise<ApiEnvelope<WithdrawalRecord>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.rejectWithdrawal(withdrawalId, reason);
      return httpRequest<WithdrawalRecord>(`/api/ops/withdrawals/${encodeURIComponent(withdrawalId)}/reject`, {
        method: 'POST',
        baseUrl: opts.baseUrl,
        body: JSON.stringify({ reason }),
      });
    },

    async runReconciler(): Promise<ApiEnvelope<ReconcileRunResult>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.runReconciler();
      return httpRequest<ReconcileRunResult>('/api/ops/reconcile/run', {
        method: 'POST',
        baseUrl: opts.baseUrl,
      });
    },

    async triggerRbf(req: RbfRequest): Promise<ApiEnvelope<WithdrawalRecord>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.triggerRbf(req);
      return httpRequest<WithdrawalRecord>(`/api/ops/withdrawals/${encodeURIComponent(req.withdrawal_id)}/rbf`, {
        method: 'POST',
        baseUrl: opts.baseUrl,
        body: JSON.stringify(req),
      });
    },

    async getChaosConfig(): Promise<ApiEnvelope<ChaosConfig>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.getChaosConfig();
      return httpRequest<ChaosConfig>('/api/chaos/config', {
        baseUrl: opts.baseUrl,
      });
    },

    async updateChaosConfig(next: Partial<ChaosConfig>): Promise<ApiEnvelope<ChaosConfig>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.updateChaosConfig(next);
      return httpRequest<ChaosConfig>('/api/chaos/config', {
        method: 'POST',
        baseUrl: opts.baseUrl,
        body: JSON.stringify(next),
      });
    },

    async getLedger(): Promise<ApiEnvelope<JournalEntry[]>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.getLedger();
      return httpRequest<JournalEntry[]>('/api/ledger/journals', {
        baseUrl: opts.baseUrl,
      });
    },

    async getInvariants(): Promise<ApiEnvelope<InvariantsReport>> {
      const opts = getOptions();
      if (opts.useMock) return mockApi.getInvariants();
      return httpRequest<InvariantsReport>('/api/ledger/invariants', {
        baseUrl: opts.baseUrl,
      });
    },
  };
}
