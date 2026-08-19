const path = require('path');
const { createJsonStore } = require('../../shared/store/jsonStore');

function getFile() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', '..', 'data');
  return path.join(DATA_DIR, 'discovery-cache.json');
}

const store = createJsonStore({ getFile, defaultData: () => ({ entries: {} }) });

function load() {
  return store.load();
}

function get(adapterId, ttlMs) {
  const entry = store.getData().entries[adapterId];
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > ttlMs) return null;
  return entry.data;
}

function getStale(adapterId) {
  const entry = store.getData().entries[adapterId];
  return entry ? entry.data : null;
}

function set(adapterId, data) {
  store.getData().entries[adapterId] = { fetchedAt: Date.now(), data };
}

function persist() {
  return store.persist();
}

module.exports = { load, get, getStale, set, persist };
