const path = require('path');
const { randomUUID } = require('crypto');
const { createJsonStore } = require('../../shared/store/jsonStore');

function getFile() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', '..', 'data');
  return path.join(DATA_DIR, 'companies.json');
}

const store = createJsonStore({ getFile, defaultData: () => ({ companies: [] }) });

function load() {
  return store.load();
}

function findByDomain(domain) {
  const d = (domain || '').toLowerCase();
  // An empty domain means "unresolved", not "same company as every other
  // unresolved one" — never merge on it, or unrelated companies collapse
  // into a single shared record.
  if (!d) return null;
  return store.getData().companies.find((c) => c.domain === d) || null;
}

function upsert({ name, domain }) {
  const d = (domain || '').toLowerCase();
  let company = findByDomain(d);
  if (company) {
    if (name && company.name === 'Unknown') company.name = name;
    return company;
  }
  company = {
    id: randomUUID(),
    name: name || d || 'Unknown',
    domain: d,
    verifiedEmails: [],
    guessedEmails: [],
    emailResolvedAt: null
  };
  store.getData().companies.push(company);
  return company;
}

function setEmails(id, { verified, guessed }) {
  const company = store.getData().companies.find((c) => c.id === id);
  if (!company) throw new Error(`Company not found: ${id}`);
  company.verifiedEmails = verified;
  company.guessedEmails = guessed;
  company.emailResolvedAt = new Date().toISOString();
  return company;
}

function persist() {
  return store.persist();
}

function getById(id) {
  return store.getData().companies.find((c) => c.id === id) || null;
}

module.exports = { load, findByDomain, getById, upsert, setEmails, persist };
