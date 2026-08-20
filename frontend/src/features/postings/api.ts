import { request } from '../../api';

export interface Posting {
  id: string;
  companyId: string;
  companyName: string;
  domain: string;
  title: string;
  tags: string[];
  stack: string[];
  type: string;
  source: string;
  listingUrl: string;
  applyUrl: string;
  location: string;
  remote: boolean;
  postedAt: string;
  status: 'new' | 'applied' | 'emailed' | 'replied' | 'rejected';
  lastEmailAt: string | null;
}

export const postingsApi = {
  list: (params: { status?: string; source?: string; q?: string } = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return request<{ postings: Posting[] }>(`/postings?${qs}`);
  },
  setStatus: (id: string, status: Posting['status']) =>
    request<{ posting: Posting }>(`/postings/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  runDiscovery: () =>
    request<{ total: number; perAdapter: Record<string, { count: number; error: string | null; cached: boolean }> }>('/discovery/run', {
      method: 'POST'
    }),
  bulkSend: (postingIds: string[], dryRun: boolean) =>
    request<{ attempted: number; skippedNoEmail: number; capped: number; sent: number }>('/email/bulk-send', {
      method: 'POST',
      body: JSON.stringify({ postingIds, dryRun })
    })
};
