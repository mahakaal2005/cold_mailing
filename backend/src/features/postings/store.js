const path = require('path');
const { randomUUID } = require('crypto');
const { createJsonStore } = require('../../shared/store/jsonStore');

const STATUSES = ['new', 'applied', 'emailed', 'replied', 'rejected'];

function getFile() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', '..', 'data');
  return path.join(DATA_DIR, 'postings.json');
}

const store = createJsonStore({ getFile, defaultData: () => ({ postings: [] }) });

function load() {
  return store.load();
}

function list({ status, source, q } = {}) {
  let out = store.getData().postings.slice();
  if (status) out = out.filter((p) => p.status === status);
  if (source) out = out.filter((p) => p.source === source);
  if (q) {
    const s = q.toLowerCase();
    out = out.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(s) ||
        (p.companyName || '').toLowerCase().includes(s) ||
        (p.tags || []).some((t) => t.toLowerCase().includes(s)) ||
        (p.stack || []).some((t) => t.toLowerCase().includes(s))
    );
  }
  return out;
}

function get(id) {
  return store.getData().postings.find((p) => p.id === id) || null;
}

function upsert(posting) {
  if (!posting.dedupeKey) throw new Error('upsert requires a dedupeKey');
  const data = store.getData();
  const existing = data.postings.find((p) => p.dedupeKey === posting.dedupeKey);
  if (existing) {
    const { id, status, discoveredAt, lastEmailAt, ...rest } = posting;
    Object.assign(existing, rest);
    return existing;
  }
  const { id, status, discoveredAt, lastEmailAt, ...rest } = posting;
  const created = {
    id: randomUUID(),
    status: 'new',
    discoveredAt: new Date().toISOString(),
    lastEmailAt: null,
    ...rest
  };
  data.postings.push(created);
  return created;
}

function setStatus(id, status) {
  if (!STATUSES.includes(status)) throw new Error(`Invalid posting status: ${status}`);
  const posting = get(id);
  if (!posting) throw new Error(`Posting not found: ${id}`);
  posting.status = status;
  if (status === 'emailed') posting.lastEmailAt = new Date().toISOString();
  return posting;
}

function persist() {
  return store.persist();
}

module.exports = { load, list, get, upsert, setStatus, persist, STATUSES };
