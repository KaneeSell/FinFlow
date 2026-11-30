import {
  normalizeServerUrl,
  type AccountDTO,
  type AutoRuleDTO,
  type BudgetOverviewDTO,
  type CashflowForecastDTO,
  type CategoryDTO,
  type ContributeGoalInput,
  type CreateAccountInput,
  type CreateAutoRuleInput,
  type CreateCategoryInput,
  type CreateGoalInput,
  type CreateInvestmentInput,
  type CreateOpenFinanceInput,
  type CreateRecurringRuleInput,
  type CreateSharedExpenseInput,
  type CreateTransactionInput,
  type CreateWebhookInput,
  type CreateWorkspaceInput,
  type CreditCardInvoiceDTO,
  type DashboardSummaryDTO,
  type GoalDTO,
  type ImportTransactionsInput,
  type InstallmentScope,
  type InvestmentAssetDTO,
  type LoginInput,
  type NetWorthSummaryDTO,
  type OpenFinanceConnectionDTO,
  type PayInvoiceInput,
  type RecurringRuleDTO,
  type RegisterInput,
  type ServerAdminConfig,
  type ServerConnectionConfig,
  type ServerStatusDTO,
  type SharedExpenseDTO,
  type SyncMutationInput,
  type TransactionDTO,
  type UpdateAccountInput,
  type UpdateCategoryInput,
  type UpdateGoalInput,
  type UpdateInvestmentInput,
  type UpdateRecurringRuleInput,
  type UpdateServerAdminConfigInput,
  type UpdateTransactionInput,
  type UserDTO,
  type WebhookConfigDTO,
  type WorkspaceDTO,
} from "@finflow/shared";

const STORAGE_SERVER_KEY = "finflow:server_config";
const STORAGE_AUTH_KEY = "finflow:auth_tokens";

import { httpRequest } from "./http";
import { isAndroidApp, type DesktopUpdatesBridge } from "./updater";

export interface DesktopServerBridge {
  getPort: () => Promise<number>;
  checkPort: (port: number) => Promise<{ available: boolean; inUseByFinFlow: boolean }>;
  setPort: (port: number) => Promise<{ ok: boolean; port?: number; apiUrl?: string; error?: string }>;
  setNetwork?: (
    port: number,
    host: string
  ) => Promise<{ ok: boolean; port?: number; host?: string; apiUrl?: string; error?: string }>;
}

declare global {
  interface Window {
    finflowDesktop?: {
      isElectron: boolean;
      defaultApiUrl: string;
      appVersion?: string;
      server?: DesktopServerBridge;
      updates?: DesktopUpdatesBridge;
    };
  }
}

export function getDefaultLocalApiUrl(): string {
  if (typeof window !== "undefined" && window.finflowDesktop?.defaultApiUrl) {
    return window.finflowDesktop.defaultApiUrl;
  }
  const envUrl = import.meta.env.VITE_API_URL as string | undefined;
  return envUrl || "http://127.0.0.1:3333";
}

export function getServerConfig(): ServerConnectionConfig {
  const android = isAndroidApp();
  try {
    const raw = localStorage.getItem(STORAGE_SERVER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ServerConnectionConfig;
      const localPort =
        typeof parsed.localPort === "number" &&
        Number.isInteger(parsed.localPort) &&
        parsed.localPort >= 1024 &&
        parsed.localPort <= 65535
          ? parsed.localPort
          : undefined;
      if (parsed.mode === "remote" && parsed.remoteUrl) {
        return { mode: "remote", remoteUrl: normalizeServerUrl(parsed.remoteUrl), localPort };
      }
      if (android) {
        return {
          mode: "remote",
          remoteUrl: parsed.remoteUrl ? normalizeServerUrl(parsed.remoteUrl) : "",
          localPort,
        };
      }
      return { mode: "local", remoteUrl: "", localPort };
    }
  } catch {
    // ignore corrupted storage
  }
  return { mode: android ? "remote" : "local", remoteUrl: "" };
}

export function saveServerConfig(config: ServerConnectionConfig): void {
  const sanitized: ServerConnectionConfig = {
    ...config,
    remoteUrl: config.mode === "remote" ? normalizeServerUrl(config.remoteUrl) : "",
  };
  localStorage.setItem(STORAGE_SERVER_KEY, JSON.stringify(sanitized));
}

export function getActiveApiBaseUrl(): string {
  const cfg = getServerConfig();
  if (cfg.mode === "remote" && cfg.remoteUrl) {
    return normalizeServerUrl(cfg.remoteUrl);
  }
  if (cfg.localPort) {
    return `http://127.0.0.1:${cfg.localPort}`;
  }
  return getDefaultLocalApiUrl().replace(/\/+$/, "");
}

export interface AuthSession {
  user: UserDTO;
  accessToken: string;
  refreshToken: string;
}

export function getStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_AUTH_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: AuthSession | null): void {
  if (!session) {
    localStorage.removeItem(STORAGE_AUTH_KEY);
  } else {
    localStorage.setItem(STORAGE_AUTH_KEY, JSON.stringify(session));
  }
}

export async function testServerHealth(baseUrl: string): Promise<{
  ok: boolean;
  mode?: string;
  version?: string;
  error?: string;
}> {
  const cleanUrl = normalizeServerUrl(baseUrl);
  if (!cleanUrl) {
    return { ok: false, error: "Informe o IP ou URL do servidor." };
  }
  try {
    const res = await httpRequest(`${cleanUrl}/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { status: string; mode?: string; version?: string };
    return { ok: data.status === "ok", mode: data.mode, version: data.version };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Falha de conexão",
    };
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const session = getStoredSession();
    if (!session?.refreshToken) return null;

    try {
      const res = await httpRequest(`${getActiveApiBaseUrl()}/api/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!res.ok) {
        saveStoredSession(null);
        return null;
      }
      const data = (await res.json()) as { accessToken: string; refreshToken: string };
      saveStoredSession({
        ...session,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      });
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(
  path: string,
  options: { method?: string; headers?: HeadersInit; body?: string; skipAuth?: boolean } = {}
): Promise<T> {
  const cfg = getServerConfig();
  if (cfg.mode === "remote" && !cfg.remoteUrl) {
    throw new ApiError(
      0,
      "Servidor remoto não configurado. Toque em 'Configurar Servidor' e informe o IP:Porta (ex: 192.168.1.99:3050)."
    );
  }

  const baseUrl = getActiveApiBaseUrl();
  const session = getStoredSession();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!options.skipAuth && session?.accessToken) {
    headers.set("Authorization", `Bearer ${session.accessToken}`);
  }

  let res = await httpRequest(`${baseUrl}${path}`, {
    method: options.method,
    body: options.body,
    headers,
  });

  if (res.status === 401 && !options.skipAuth && session?.refreshToken) {
    const newAccessToken = await refreshAccessToken();
    if (newAccessToken) {
      headers.set("Authorization", `Bearer ${newAccessToken}`);
      res = await httpRequest(`${baseUrl}${path}`, {
        method: options.method,
        body: options.body,
        headers,
      });
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = (await res.json().catch(() => ({}))) as { message?: string };
  if (!res.ok) {
    throw new ApiError(res.status, data.message ?? `Erro na requisição (${res.status})`);
  }
  return data as T;
}

export const api = {
  auth: {
    register: (input: RegisterInput) =>
      request<AuthSession>("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
        skipAuth: true,
      }),
    login: (input: LoginInput) =>
      request<AuthSession>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
        skipAuth: true,
      }),
    logout: (refreshToken?: string) =>
      request<{ ok: boolean }>("/api/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
      }),
    me: () => request<UserDTO>("/api/v1/auth/me"),
  },
  dashboard: {
    summary: (
      month: string,
      opts?: { historyMonths?: number; fromMonth?: string; toMonth?: string }
    ) => {
      const params = new URLSearchParams({ month });
      if (opts?.historyMonths) params.set("historyMonths", String(opts.historyMonths));
      if (opts?.fromMonth) params.set("fromMonth", opts.fromMonth);
      if (opts?.toMonth) params.set("toMonth", opts.toMonth);
      return request<DashboardSummaryDTO>(`/api/v1/dashboard/summary?${params.toString()}`);
    },
  },
  accounts: {
    list: () => request<AccountDTO[]>("/api/v1/accounts"),
    create: (input: CreateAccountInput) =>
      request<AccountDTO>("/api/v1/accounts", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: UpdateAccountInput) =>
      request<AccountDTO>(`/api/v1/accounts/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      request<void>(`/api/v1/accounts/${id}`, { method: "DELETE" }),
  },
  categories: {
    list: () => request<CategoryDTO[]>("/api/v1/categories"),
    create: (input: CreateCategoryInput) =>
      request<CategoryDTO>("/api/v1/categories", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: UpdateCategoryInput) =>
      request<CategoryDTO>(`/api/v1/categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      request<void>(`/api/v1/categories/${id}`, { method: "DELETE" }),
  },
  transactions: {
    list: (filters: Record<string, string | undefined> = {}) => {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(filters)) {
        if (v) params.set(k, v);
      }
      const qs = params.toString();
      return request<TransactionDTO[]>(`/api/v1/transactions${qs ? `?${qs}` : ""}`);
    },
    create: (input: CreateTransactionInput) =>
      request<TransactionDTO>("/api/v1/transactions", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: UpdateTransactionInput) =>
      request<TransactionDTO>(`/api/v1/transactions/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    toggleStatus: (id: string) =>
      request<TransactionDTO>(`/api/v1/transactions/${id}/toggle-status`, {
        method: "PATCH",
      }),
    remove: (id: string, scope?: InstallmentScope) =>
      request<void>(`/api/v1/transactions/${id}${scope ? `?scope=${scope}` : ""}`, {
        method: "DELETE",
      }),
    importRows: (input: ImportTransactionsInput) =>
      request<{ imported: number; skipped: number }>("/api/v1/transactions/import", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    exportCsvUrl: () => `${getActiveApiBaseUrl()}/api/v1/transactions/export?format=csv`,
    exportCsvText: async () => {
      const session = getStoredSession();
      const res = await httpRequest(`${getActiveApiBaseUrl()}/api/v1/transactions/export?format=csv`, {
        headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
      });
      if (!res.ok) throw new ApiError(res.status, "Erro ao exportar CSV");
      return res.text();
    },
  },
  creditCards: {
    invoices: (month: string) =>
      request<CreditCardInvoiceDTO[]>(
        `/api/v1/credit-cards/invoices?month=${encodeURIComponent(month)}`
      ),
    payInvoice: (accountId: string, input: PayInvoiceInput) =>
      request<{ ok: boolean; paidCents: number }>(
        `/api/v1/credit-cards/${accountId}/pay-invoice`,
        {
          method: "POST",
          body: JSON.stringify(input),
        }
      ),
  },
  budgets: {
    list: (month: string) =>
      request<BudgetOverviewDTO[]>(`/api/v1/budgets?month=${encodeURIComponent(month)}`),
  },
  goals: {
    list: () => request<GoalDTO[]>("/api/v1/goals"),
    create: (input: CreateGoalInput) =>
      request<GoalDTO>("/api/v1/goals", { method: "POST", body: JSON.stringify(input) }),
    update: (id: string, input: UpdateGoalInput) =>
      request<GoalDTO>(`/api/v1/goals/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    contribute: (id: string, input: ContributeGoalInput) =>
      request<GoalDTO>(`/api/v1/goals/${id}/contribute`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    remove: (id: string) => request<void>(`/api/v1/goals/${id}`, { method: "DELETE" }),
  },
  integrations: {
    rates: () =>
      request<{
        source: "live" | "fallback";
        updatedAt: string;
        rates: { usdBrl: number; eurBrl: number; btcBrl: number };
      }>("/api/v1/integrations/rates"),
    bcb: () =>
      request<{
        source: "live" | "fallback";
        updatedAt: string;
        selicPercent: number;
        ipcaPercent12m: number;
      }>("/api/v1/integrations/bcb"),
    holidays: (year: number) =>
      request<{
        source: "live" | "fallback";
        year: string;
        holidays: Array<{ date: string; name: string; type: string }>;
      }>(`/api/v1/integrations/holidays/${year}`),
  },
  rules: {
    list: () => request<AutoRuleDTO[]>("/api/v1/rules"),
    create: (input: CreateAutoRuleInput) =>
      request<AutoRuleDTO>("/api/v1/rules", { method: "POST", body: JSON.stringify(input) }),
    remove: (id: string) => request<void>(`/api/v1/rules/${id}`, { method: "DELETE" }),
  },
  forecast: {
    get: (months: 3 | 6 | 12 = 6) =>
      request<CashflowForecastDTO>(`/api/v1/forecast?months=${months}`),
  },
  sync: {
    batch: (mutations: SyncMutationInput[]) =>
      request<{ applied: number; duplicates: number; syncedAt: string }>("/api/v1/sync/batch", {
        method: "POST",
        body: JSON.stringify({ mutations }),
      }),
  },
  security: {
    status: () => request<{ totpEnabled: boolean; pinEnabled: boolean }>("/api/v1/security/status"),
    setup2fa: () =>
      request<{ secret: string; otpauthUrl: string }>("/api/v1/security/2fa/setup", {
        method: "POST",
      }),
    enable2fa: (code: string) =>
      request<{ totpEnabled: boolean }>("/api/v1/security/2fa/enable", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
    disable2fa: () =>
      request<{ totpEnabled: boolean }>("/api/v1/security/2fa/disable", { method: "POST" }),
    setPin: (pin: string) =>
      request<{ pinEnabled: boolean }>("/api/v1/security/pin", {
        method: "POST",
        body: JSON.stringify({ pin }),
      }),
    exportEncryptedBackup: (passphrase: string) =>
      request<Record<string, unknown>>("/api/v1/security/backup/export", {
        method: "POST",
        body: JSON.stringify({ passphrase }),
      }),
  },
  webhooks: {
    list: () => request<WebhookConfigDTO[]>("/api/v1/webhooks"),
    create: (input: CreateWebhookInput) =>
      request<WebhookConfigDTO>("/api/v1/webhooks", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    test: (id: string) =>
      request<{ delivered: boolean; status?: number; error?: string }>(
        `/api/v1/webhooks/${id}/test`,
        { method: "POST" }
      ),
    remove: (id: string) => request<void>(`/api/v1/webhooks/${id}`, { method: "DELETE" }),
  },
  investments: {
    list: () => request<InvestmentAssetDTO[]>("/api/v1/investments"),
    create: (input: CreateInvestmentInput) =>
      request<InvestmentAssetDTO>("/api/v1/investments", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: UpdateInvestmentInput) =>
      request<InvestmentAssetDTO>(`/api/v1/investments/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    remove: (id: string) => request<void>(`/api/v1/investments/${id}`, { method: "DELETE" }),
    netWorth: () => request<NetWorthSummaryDTO>("/api/v1/investments/net-worth"),
  },
  workspaces: {
    list: () => request<WorkspaceDTO[]>("/api/v1/workspaces"),
    create: (input: CreateWorkspaceInput) =>
      request<WorkspaceDTO>("/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    addMember: (id: string, memberName: string) =>
      request<{ id: string; memberName: string }>(`/api/v1/workspaces/${id}/members`, {
        method: "POST",
        body: JSON.stringify({ memberName }),
      }),
    expenses: (id: string) =>
      request<{
        expenses: SharedExpenseDTO[];
        balances: Array<{ memberName: string; netBalanceCents: number }>;
      }>(`/api/v1/workspaces/${id}/expenses`),
    createExpense: (id: string, input: CreateSharedExpenseInput) =>
      request<SharedExpenseDTO>(`/api/v1/workspaces/${id}/expenses`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    settleExpense: (id: string, expenseId: string) =>
      request<{ id: string; settled: boolean }>(
        `/api/v1/workspaces/${id}/expenses/${expenseId}/settle`,
        { method: "PATCH" }
      ),
  },
  openFinance: {
    list: () => request<OpenFinanceConnectionDTO[]>("/api/v1/open-finance/connections"),
    connect: (input: CreateOpenFinanceInput) =>
      request<OpenFinanceConnectionDTO>("/api/v1/open-finance/connections", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    sync: (id: string) =>
      request<{ syncedAt: string; imported: number }>(
        `/api/v1/open-finance/connections/${id}/sync`,
        { method: "POST" }
      ),
    remove: (id: string) =>
      request<void>(`/api/v1/open-finance/connections/${id}`, { method: "DELETE" }),
  },
  insights: {
    get: () =>
      request<{
        month: string;
        netWorthCents: number;
        recurringSharePercent: number;
        fire: { fireNumberCents: number; progressPercent: number; yearsToFire: number | null };
        tips: string[];
      }>("/api/v1/insights"),
    parseNl: (text: string) =>
      request<{
        title: string;
        amountCents: number;
        type: "INCOME" | "EXPENSE";
        date: string;
        categoryId: string | null;
      }>("/api/v1/insights/parse-nl", {
        method: "POST",
        body: JSON.stringify({ text }),
      }),
    parseNfce: (input: string) =>
      request<{
        valid: boolean;
        accessKey: string | null;
        cnpj: string | null;
        yearMonth: string | null;
        amountCents: number | null;
      }>("/api/v1/insights/parse-nfce", {
        method: "POST",
        body: JSON.stringify({ input }),
      }),
  },
  recurring: {
    list: () => request<RecurringRuleDTO[]>("/api/v1/recurring"),
    create: (input: CreateRecurringRuleInput) =>
      request<RecurringRuleDTO>("/api/v1/recurring", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: UpdateRecurringRuleInput) =>
      request<RecurringRuleDTO>(`/api/v1/recurring/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    materialize: (id: string, status: "PAID" | "PENDING" = "PAID") =>
      request<{ transaction: TransactionDTO; rule: RecurringRuleDTO }>(
        `/api/v1/recurring/${id}/materialize`,
        {
          method: "POST",
          body: JSON.stringify({ status }),
        }
      ),
    processDue: () =>
      request<{ processed: number }>("/api/v1/recurring/process-due", {
        method: "POST",
      }),
    remove: (id: string) =>
      request<void>(`/api/v1/recurring/${id}`, { method: "DELETE" }),
  },
  server: {
    getStatus: () => request<ServerStatusDTO>("/api/v1/server/status"),
    getConfig: () => request<ServerAdminConfig>("/api/v1/server/config"),
    checkPort: (port: number) =>
      request<{ port: number; available: boolean; inUseByFinFlow: boolean }>(
        `/api/v1/server/check-port?port=${port}`
      ),
    updateConfig: (input: UpdateServerAdminConfigInput) =>
      request<ServerAdminConfig & { ok: boolean; restarting: boolean }>("/api/v1/server/config", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    vacuum: () =>
      request<{ ok: boolean; beforeBytes: number; afterBytes: number }>(
        "/api/v1/server/maintenance/vacuum",
        { method: "POST" }
      ),
    createBackup: () =>
      request<{
        ok: boolean;
        backup: { name: string; sizeBytes: number; createdAt: string };
        backups: Array<{ name: string; sizeBytes: number; createdAt: string }>;
      }>("/api/v1/server/backup", { method: "POST" }),
    revokeExpiredSessions: () =>
      request<{ ok: boolean; deleted: number }>("/api/v1/server/sessions/revoke-expired", {
        method: "POST",
      }),
    restart: () =>
      request<{ ok: boolean; restarting: boolean }>("/api/v1/server/restart", {
        method: "POST",
      }),
  },
};
