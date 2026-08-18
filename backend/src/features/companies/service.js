// backend/src/features/companies/service.js
const store = require('./store');
const { resolveEmailForDomain } = require('./resolveEmail');

const RESOLVE_TTL_MS = 24 * 60 * 60 * 1000;

function isStale(company) {
  if (!company.emailResolvedAt) return true;
  return Date.now() - new Date(company.emailResolvedAt).getTime() > RESOLVE_TTL_MS;
}

async function ensureCompanyWithEmail({ name, domain }, { hunterKey, deps } = {}) {
  const d = (domain || '').toLowerCase();
  let company = store.upsert({ name, domain: d });
  if (!d) return company;
  if (isStale(company)) {
    const { verified, guessed } = await resolveEmailForDomain(d, { hunterKey, ...(deps || {}) });
    company = store.setEmails(company.id, { verified, guessed });
  }
  return company;
}

module.exports = { ensureCompanyWithEmail, isStale, RESOLVE_TTL_MS };
