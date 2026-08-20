// backend/src/features/discovery/service.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function withTempDataDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'discovery-svc-'));
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  for (const mod of ['./service', '../postings/store', '../companies/store', '../companies/service', './cache']) {
    try {
      delete require.cache[require.resolve(mod)];
    } catch {}
  }
  const postingsStore = require('../postings/store');
  const service = require('./service');
  try {
    return fn({ postingsStore, service });
  } finally {
    process.env.DATA_DIR = prev;
  }
}

test('runs adapters in parallel, ingests results, and survives one adapter failing', async () => {
  await withTempDataDir(async ({ postingsStore, service }) => {
    postingsStore.load();
    const goodAdapter = { id: 'good', fetchPostings: async () => [{ companyName: 'Acme', title: 'Android Intern', applyUrl: 'https://acme.com/j' }] };
    const badAdapter = {
      id: 'bad',
      fetchPostings: async () => {
        throw new Error('site down');
      }
    };
    const result = await service.runDiscovery({ adapters: [goodAdapter, badAdapter], settings: {} });
    assert.equal(result.perAdapter.good.count, 1);
    assert.equal(result.perAdapter.bad.error, 'site down');
    assert.equal(postingsStore.list().length, 1);
    assert.equal(postingsStore.list()[0].companyName, 'Acme');
  });
});

test('deduplicates postings surfaced by two adapters before ingesting', async () => {
  await withTempDataDir(async ({ postingsStore, service }) => {
    postingsStore.load();
    const same = { companyName: 'Acme', title: 'Android Intern', applyUrl: 'https://acme.com/j' };
    const a = { id: 'a', fetchPostings: async () => [same] };
    const b = { id: 'b', fetchPostings: async () => [same] };
    await service.runDiscovery({ adapters: [a, b], settings: {} });
    assert.equal(postingsStore.list().length, 1);
  });
});

test('rejects a second overlapping run instead of racing store reloads', async () => {
  await withTempDataDir(async ({ postingsStore, service }) => {
    postingsStore.load();
    let resolveFetch;
    const slowAdapter = {
      id: 'slow',
      fetchPostings: () => new Promise((resolve) => { resolveFetch = resolve; })
    };
    const firstRun = service.runDiscovery({ adapters: [slowAdapter], settings: {} });
    await assert.rejects(
      () => service.runDiscovery({ adapters: [slowAdapter], settings: {} }),
      /already in progress/
    );
    resolveFetch([]);
    await firstRun;
  });
});
