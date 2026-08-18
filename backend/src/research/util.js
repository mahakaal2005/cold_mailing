const dns = require('dns').promises;
const { getDb } = require('../store');

const INTERN_KEYWORDS = ['intern', 'internship', 'internships', 'student', 'graduate', 'entry level', 'junior', 'co-op', 'trainee'];
const JOB_BOARD_DOMAINS = new Set([
  'remotive.com', 'remotive.io', 'arbeitnow.com', 'jobicy.com', 'remoteok.com', 'himalayas.app',
  'reddit.com', 'www.reddit.com', 'news.ycombinator.com', 'ycombinator.com', 'linkedin.com',
  'indeed.com', 'glassdoor.com', 'lever.co', 'greenhouse.io', 'ashbyhq.com', 'weworkremotely.com',
  'join.com', 'workable.com'
]);

function isInternish(title) {
  const t = (title || '').toLowerCase();
  return INTERN_KEYWORDS.some((k) => t.includes(k));
}

function isAndroidish(title) {
  const t = (title || '').toLowerCase();
  return t.includes('android') || (t.includes('mobile') && t.includes('kotlin')) || t.includes('kotlin');
}

function deriveDomainFromUrl(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function checkMx(domain) {
  try {
    const result = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, rej) => setTimeout(() => rej(new Error('MX lookup timed out')), 5000))
    ]);
    return result && result.length > 0;
  } catch {
    return false;
  }
}

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function extractEmailsFromText(text) {
  return [...new Set((text || '').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])]
    .filter((e) => EMAIL_RE.test(e) && !/[\r\n]/.test(e))
    .slice(0, 8);
}

async function resolveEmails(company) {
  const { hunterKey } = getDb().settings.search;
  const verified = [];
  const guessed = [];
  const seen = new Set();

  const pushVerified = (e) => {
    const v = (e || '').trim().toLowerCase();
    if (v && EMAIL_RE.test(v) && !seen.has(v)) {
      seen.add(v);
      verified.push(v);
    }
  };
  const pushGuessed = (e) => {
    const v = (e || '').trim().toLowerCase();
    if (v && EMAIL_RE.test(v) && !seen.has(v)) {
      seen.add(v);
      guessed.push(v);
    }
  };

  // Emails discovered from the posting text itself are strong signals.
  extractEmailsFromText(company.jobDescription).forEach(pushVerified);

  // Preserve provider-supplied suggested emails (e.g. HN/Reddit extracted).
  (company.suggestedEmails || []).forEach((e) => {
    if (EMAIL_RE.test(e)) pushVerified(e);
  });

  const domain = (company.domain || deriveDomainFromUrl(company.website) || '')
    .toLowerCase()
    .replace(/^www\./, '');

  if (hunterKey && domain && !JOB_BOARD_DOMAINS.has(domain)) {
    try {
      const r = await fetch(
        `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&api_key=${encodeURIComponent(hunterKey)}&limit=10`,
        { signal: AbortSignal.timeout(15000) }
      );
      const data = await r.json();
      const emails = data?.data?.emails || [];
      for (const e of emails) {
        const val = e.value;
        if (e.type === 'personal' || e.type === 'generic') pushVerified(val);
      }
    } catch (e) {
      console.error('[hunter] lookup failed', e.message);
    }
  }

  // MX-backed pattern guesses are weak signals - never auto-promote these.
  if (domain && !JOB_BOARD_DOMAINS.has(domain) && verified.length === 0) {
    const accepted = await checkMx(domain);
    if (accepted) {
      ['careers', 'hr', 'jobs', 'recruiting', 'talent', 'hiring'].forEach((p) => pushGuessed(`${p}@${domain}`));
    }
  }

  return { verified, guessed };
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = (item.name || item.company || '').toLowerCase().trim();
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function toCompany(raw) {
  const domain = raw.domain || deriveDomainFromUrl(raw.website || raw.jobUrl || '');
  return {
    name: raw.name || raw.company || 'Unknown',
    domain,
    website: raw.website || (domain && !JOB_BOARD_DOMAINS.has(domain) ? `https://${domain}` : ''),
    careersUrl: raw.careersUrl || (JOB_BOARD_DOMAINS.has(domain) ? '' : raw.jobUrl || ''),
    jobTitle: raw.title || raw.jobTitle || 'Android Developer Internship',
    jobUrl: raw.jobUrl || '',
    jobDescription: raw.description || raw.jobDescription || '',
    location: raw.location || '',
    stipend: raw.stipend || '',
    duration: raw.duration || '',
    remote: !!raw.remote,
    source: raw.source || 'research',
    postedAt: raw.postedAt || new Date().toISOString(),
    suggestedEmails: raw.suggestedEmails || [],
    guessedEmails: raw.guessedEmails || [],
    intern: !!raw.intern,
    ats: raw.ats || ''
  };
}

module.exports = {
  isInternish,
  isAndroidish,
  deriveDomainFromUrl,
  checkMx,
  resolveEmails,
  dedupe,
  toCompany,
  extractEmailsFromText,
  JOB_BOARD_DOMAINS
};
