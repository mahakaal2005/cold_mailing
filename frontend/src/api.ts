const BASE = '/api';
const TOKEN_KEY = 'internship_radar_token';

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}
export function setToken(t: string) {
  localStorage.setItem(TOKEN_KEY, t);
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export function onUnauthorized(handler: () => void) {
  window.addEventListener('intrn-auth-required', handler);
  return () => window.removeEventListener('intrn-auth-required', handler);
}

function emitUnauthorized() {
  clearToken();
  window.dispatchEvent(new Event('intrn-auth-required'));
}

export async function request<T>(path: string, options: RequestInit = {}, timeoutMs = 120000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers: Record<string, string> = { ...(options.headers as Record<string, string>) };
  if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  try {
    const res = await fetch(`${BASE}${path}`, { ...options, headers, signal: controller.signal });
    if (res.status === 401) {
      const data = await res.json().catch(() => ({}));
      if (data.authRequired) emitUnauthorized();
      else throw new Error(data.error || 'Unauthorized');
    }
    if (!res.ok) {
      let msg = res.statusText;
      try {
        const data = await res.json();
        msg = data.error || msg;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    return res.json() as Promise<T>;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Request timed out - the operation was cancelled');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () => request<{ ok: boolean }>('/health', {}, 8000),

  authStatus: () => request<{ configured: boolean }>('/auth/status', {}, 8000),
  login: (token: string) => request<{ ok: boolean }>('/auth/login', { method: 'POST', body: JSON.stringify({ token }) }, 8000),

  post: <T = unknown>(path: string, body: unknown, timeoutMs?: number) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }, timeoutMs),

  getCompanies: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request<{ companies: import('./types').Company[] }>(`/companies?${qs}`);
  },
  getStats: () =>
    request<{
      total: number;
      remote: number;
      byStatus: Record<string, number>;
      bySource: Record<string, { total: number; replied: number; sent: number }>;
      sent: number;
      replied: number;
    }>('/companies/stats'),
  createCompany: (body: Partial<import('./types').Company>) => request('/companies', { method: 'POST', body: JSON.stringify(body) }),
  importCompanies: (rows: unknown[]) =>
    request<{ imported: number; skipped: number; companies: import('./types').Company[] }>('/companies/import', {
      method: 'POST',
      body: JSON.stringify({ companies: rows })
    }),
  updateCompany: (id: string, body: Partial<import('./types').Company>) => request(`/companies/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteCompany: (id: string) => request(`/companies/${id}`, { method: 'DELETE' }),

  getSources: () => request<{ sources: import('./types').SourceStatus[] }>('/research/sources'),
  discover: (
    body: { query?: string; sources?: string[]; remoteOnly?: boolean; maxResults?: number; resolveEmail?: boolean; enrichAts?: boolean },
    timeoutMs = 240000
  ) =>
    request<{
      query: string;
      remoteOnly: boolean;
      total: number;
      companies: import('./types').DiscoveredCompany[];
      sourcesUsed: string[];
      sourceCounts: Record<string, number>;
    }>('/research/discover', { method: 'POST', body: JSON.stringify(body) }, timeoutMs),

  getSettings: () =>
    request<{ settings: import('./types').Settings; sequences: import('./types').SequenceStep[]; resume: import('./types').ResumeInfo | null }>('/settings'),
  saveSettings: (body: Partial<import('./types').Settings>) => request('/settings', { method: 'PUT', body: JSON.stringify(body) }),
  testAi: () => request<{ ok: boolean; subject: string; body: string }>('/settings/ai/test', { method: 'POST', body: JSON.stringify({}) }, 60000),
  renderEmail: (body: { company?: Record<string, unknown>; subject?: string; body?: string; useAi?: boolean }) =>
    request<{ subject: string; body: string; ai: boolean }>('/emails/render', { method: 'POST', body: JSON.stringify(body) }, 60000),
  saveSequences: (sequences: import('./types').SequenceStep[]) =>
    request<{ ok: boolean; sequences: import('./types').SequenceStep[] }>('/settings/sequences', { method: 'PUT', body: JSON.stringify({ sequences }) }),

  uploadResume: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${BASE}/resume`, { method: 'POST', body: fd, headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Upload failed');
    }
    return res.json();
  },

  getEmailStatus: () => request<{ log: import('./types').EmailBatch[] }>('/emails/status'),
  getBatch: (id: string) => request<{ batch: import('./types').EmailBatch }>(`/emails/status/${id}`),
  sendEmails: (body: { companyIds: string[]; stepIndex?: number; attachResume?: boolean; dryRun?: boolean; delayMs?: number }) =>
    request<{ batchId: string; total: number; dryRun: boolean }>('/emails/send', { method: 'POST', body: JSON.stringify(body) }),
  testEmail: (body: { to: string; subject: string; body: string }) => request<{ ok: boolean; messageId?: string }>('/emails/test', { method: 'POST', body: JSON.stringify(body) }),
  verifyEmails: (emails: string[]) => request<{ results: import('./types').VerifyResult[] }>('/emails/verify', { method: 'POST', body: JSON.stringify({ emails }) })
};
