const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function withTempDataDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'companies-'));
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

test('upsert creates once per domain, second call returns the same company', () => {
  withTempDataDir((store) => {
    store.load();
    const a = store.upsert({ name: 'Acme', domain: 'acme.com' });
    const b = store.upsert({ name: 'Acme Robotics', domain: 'acme.com' });
    assert.equal(a.id, b.id);
    assert.equal(a.verifiedEmails.length, 0);
  });
});

test('setEmails stamps emailResolvedAt', () => {
  withTempDataDir((store) => {
    store.load();
    const c = store.upsert({ name: 'Acme', domain: 'acme.com' });
    const updated = store.setEmails(c.id, { verified: ['a@acme.com'], guessed: [] });
    assert.equal(updated.verifiedEmails[0], 'a@acme.com');
    assert.ok(updated.emailResolvedAt);
  });
});

test('upsert with an empty domain never merges into another empty-domain company', () => {
  withTempDataDir((store) => {
    store.load();
    const a = store.upsert({ name: 'Alpha Inc', domain: '' });
    const b = store.upsert({ name: 'Beta LLC', domain: '' });
    assert.notEqual(a.id, b.id);
    assert.equal(store.findByDomain(''), null);
  });
});

test('getById returns the company or null', () => {
  withTempDataDir((store) => {
    store.load();
    const c = store.upsert({ name: 'Acme', domain: 'acme.com' });
    assert.equal(store.getById(c.id)?.name, 'Acme');
    assert.equal(store.getById('missing'), null);
  });
});
