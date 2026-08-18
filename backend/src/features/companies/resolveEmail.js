const dns = require('dns').promises;

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const GUESS_PREFIXES = ['careers', 'hr', 'jobs', 'recruiting', 'talent', 'hiring'];

async function checkMx(domain, resolveMx) {
  try {
    const result = await Promise.race([
      resolveMx(domain),
      new Promise((_, rej) => setTimeout(() => rej(new Error('MX lookup timed out')), 5000))
    ]);
    return Array.isArray(result) && result.length > 0;
  } catch {
    return false;
  }
}

async function resolveEmailForDomain(domain, { hunterKey, fetchImpl = fetch, resolveMx = dns.resolveMx } = {}) {
  const d = (domain || '').toLowerCase().replace(/^www\./, '');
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

  if (!d) return { verified, guessed };

  if (hunterKey) {
    try {
      const r = await fetchImpl(
        `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(d)}&api_key=${encodeURIComponent(hunterKey)}&limit=10`,
        { signal: AbortSignal.timeout(15000) }
      );
      const data = await r.json();
      const emails = (data && data.data && data.data.emails) || [];
      for (const e of emails) {
        if (e.type === 'personal' || e.type === 'generic') pushVerified(e.value);
      }
    } catch (e) {
      console.error('[resolveEmail] hunter lookup failed', e.message);
    }
  }

  if (verified.length === 0) {
    const accepted = await checkMx(d, resolveMx);
    if (accepted) GUESS_PREFIXES.forEach((p) => pushGuessed(`${p}@${d}`));
  }

  return { verified, guessed };
}

module.exports = { resolveEmailForDomain, checkMx, EMAIL_RE, GUESS_PREFIXES };
