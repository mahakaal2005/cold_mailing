const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createJsonStore } = require('./jsonStore');

function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jsonstore-')), 'db.json');
}

test('load() returns default data when file is missing', () => {
  const file = tmpFile();
  const store = createJsonStore({ getFile: () => file, defaultData: () => ({ items: [] }) });
  const data = store.load();
  assert.deepEqual(data, { items: [] });
});

test('persist() then load() round-trips data', async () => {
  const file = tmpFile();
  const store = createJsonStore({ getFile: () => file, defaultData: () => ({ items: [] }) });
  store.load();
  store.getData().items.push('a');
  await store.persist();
  const store2 = createJsonStore({ getFile: () => file, defaultData: () => ({ items: [] }) });
  const reloaded = store2.load();
  assert.deepEqual(reloaded, { items: ['a'] });
});

test('load() backs up and resets on corrupted JSON', () => {
  const file = tmpFile();
  fs.writeFileSync(file, '{not valid json');
  const store = createJsonStore({ getFile: () => file, defaultData: () => ({ items: [] }) });
  const data = store.load();
  assert.deepEqual(data, { items: [] });
  const dir = path.dirname(file);
  const backups = fs.readdirSync(dir).filter((f) => f.includes('.corrupt-'));
  assert.equal(backups.length, 1);
});
