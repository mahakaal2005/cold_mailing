// backend/src/features/companies/service.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function withTempDataDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'companies-svc-'));
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  delete require.cache[require.resolve('./store')];
  delete require.cache[require.resolve('./service')];
  const store = require('./store');
  const service = require('./service');
  try {
    return fn({ store, service });
  } finally {
    process.env.DATA_DIR = prev;
  }
}

test('resolves email once per domain even when called twice', async () => {
  await withTempDataDir(async ({ store, service }) => {
    store.load();
    let calls = 0;
    const resolveMx = async () => {
      calls++;
      return [{ exchange: 'mx.acme.com' }];
    };
    const first = await service.ensureCompanyWithEmail({ name: 'Acme', domain: 'acme.com' }, { deps: { resolveMx } });
    const second = await service.ensureCompanyWithEmail({ name: 'Acme', domain: 'acme.com' }, { deps: { resolveMx } });
    assert.equal(first.id, second.id);
    assert.equal(calls, 1);
    assert.ok(second.guessedEmails.includes('careers@acme.com'));
  });
});

test('skips resolution entirely when domain is empty', async () => {
  await withTempDataDir(async ({ store, service }) => {
    store.load();
    const company = await service.ensureCompanyWithEmail({ name: 'Unknown Co', domain: '' }, {});
    assert.equal(company.domain, '');
    assert.equal(company.emailResolvedAt, null);
  });
});
