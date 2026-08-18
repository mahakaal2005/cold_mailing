const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function withTempDataDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postings-'));
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  delete require.cache[require.resolve('./store')];
  const store = require('./store');
  try {
    return fn(store);
  } finally {
    process.env.DATA_DIR = prev;
  }
}

test('upsert creates a new posting with defaults', () => {
  withTempDataDir((store) => {
    store.load();
    const p = store.upsert({ dedupeKey: 'acme.com::android intern', companyName: 'Acme', title: 'Android Intern' });
    assert.equal(p.status, 'new');
    assert.ok(p.id);
    assert.ok(p.discoveredAt);
    assert.equal(p.lastEmailAt, null);
  });
});

test('upsert with the same dedupeKey merges into the existing posting, preserving status', () => {
  withTempDataDir((store) => {
    store.load();
    const first = store.upsert({ dedupeKey: 'acme.com::android intern', companyName: 'Acme', title: 'Android Intern' });
    store.setStatus(first.id, 'applied');
    const second = store.upsert({ dedupeKey: 'acme.com::android intern', companyName: 'Acme', title: 'Android Intern (Remote)' });
    assert.equal(second.id, first.id);
    assert.equal(second.status, 'applied');
    assert.equal(store.list().length, 1);
  });
});

test('setStatus rejects an unknown status', () => {
  withTempDataDir((store) => {
    store.load();
    const p = store.upsert({ dedupeKey: 'x::y', companyName: 'X', title: 'Y' });
    assert.throws(() => store.setStatus(p.id, 'bogus'), /Invalid posting status/);
  });
});

test('list filters by status', () => {
  withTempDataDir((store) => {
    store.load();
    const a = store.upsert({ dedupeKey: 'a::1', companyName: 'A', title: '1' });
    store.upsert({ dedupeKey: 'b::2', companyName: 'B', title: '2' });
    store.setStatus(a.id, 'applied');
    assert.equal(store.list({ status: 'applied' }).length, 1);
    assert.equal(store.list({ status: 'new' }).length, 1);
  });
});

test('upsert on new dedupeKey rejects caller-supplied protected fields', () => {
  withTempDataDir((store) => {
    store.load();
    const callerId = '00000000-0000-0000-0000-000000000000';
    const callerDiscoveredAt = '2020-01-01T00:00:00.000Z';
    const callerLastEmailAt = '2021-01-01T00:00:00.000Z';
    const p = store.upsert({
      dedupeKey: 'untrusted-source::posting-1',
      companyName: 'Untrusted Co',
      title: 'Job',
      id: callerId,
      status: 'replied',
      discoveredAt: callerDiscoveredAt,
      lastEmailAt: callerLastEmailAt
    });
    assert.notEqual(p.id, callerId, 'id must be generated, not caller-supplied');
    assert.equal(p.status, 'new', 'status must be new, not caller-supplied');
    assert.notEqual(p.discoveredAt, callerDiscoveredAt, 'discoveredAt must be fresh, not caller-supplied');
    assert.equal(p.lastEmailAt, null, 'lastEmailAt must be null, not caller-supplied');
  });
});
