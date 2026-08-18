export type CompanyStatus = 'new' | 'queued' | 'sent' | 'opened' | 'replied' | 'rejected' | 'skipped';

export interface HistoryEntry {
  at: string;
  from: string;
  to: string;
}

export interface Company {
  id: string;
  name: string;
  domain?: string;
  website?: string;
  careersUrl?: string;
  email?: string;
  contactName?: string;
  location?: string;
  remote: boolean;
  source?: string;
  jobTitle?: string;
  jobUrl?: string;
  jobDescription?: string;
  status: CompanyStatus;
  notes?: string;
  suggestedEmails?: string[];
  guessedEmails?: string[];
  verifiedEmails?: string[];
  postedAt?: string;
  emailStep?: number;
  lastEmailAt?: string;
  ats?: string;
  history?: HistoryEntry[];
  createdAt: string;
  updatedAt?: string;
}

export interface DiscoveredCompany {
  name: string;
  domain?: string;
  website?: string;
  careersUrl?: string;
  jobTitle?: string;
  jobUrl?: string;
  jobDescription?: string;
  location?: string;
  remote: boolean;
  source?: string;
  postedAt?: string;
  suggestedEmails?: string[];
  guessedEmails?: string[];
  intern?: boolean;
  ats?: string;
}

export interface SourceStatus {
  id: string;
  label: string;
  needsKey: boolean;
  remote: boolean;
  configured: boolean;
}

export interface SequenceStep {
  id: string;
  delayDays: number;
  subject: string;
  body: string;
}

export interface Settings {
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    fromName: string;
    fromEmail: string;
  };
  search: {
    serpApiKey: string;
    tavilyKey: string;
    hunterKey: string;
    kickboxKey: string;
    remoteOnly: boolean;
    maxResults: number;
  };
  sending: {
    delayMs: number;
    dryRun: boolean;
    dailyCap: number;
  };
  ai: {
    enabled: boolean;
    provider: 'groq' | 'google' | 'anthropic' | 'openai';
    model: string;
    baseUrl: string;
    apiKey: string;
  };
  hasSmtpPass?: boolean;
  hasSerpApiKey?: boolean;
  hasTavilyKey?: boolean;
  hasHunterKey?: boolean;
  hasKickboxKey?: boolean;
  hasAiKey?: boolean;
}

export interface ResumeInfo {
  filename: string;
  storedName: string;
  size: number;
  mime: string;
  uploadedAt: string;
}

export interface EmailLogItem {
  companyId: string;
  companyName: string;
  to: string;
  subject: string;
  step?: number;
  status: 'pending' | 'dry-run' | 'sent' | 'failed';
  sentAt: string | null;
  error: string | null;
}

export interface EmailBatch {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  dryRun: boolean;
  delayMs: number;
  total: number;
  sent: number;
  failed: number;
  status: 'running' | 'done' | 'error';
  items: EmailLogItem[];
  error: string | null;
}

export interface VerifyResult {
  email: string;
  mx: boolean;
  kickbox: string | null;
  ok: boolean;
}
