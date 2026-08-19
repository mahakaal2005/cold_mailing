const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function withTempDataDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'discovery-cache-'));
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  delete require.cache[require.resolve('./cache')];
  const cache = require('./cache');
  try {
    return fn(cache);
  } finally {
    process.env.DATA_DIR = prev;
  }
}

test('get() returns null before anything is cached', () => {
  withTempDataDir((cache) => {
    cache.load();
    assert.equal(cache.get('wellfound', 6 * 60 * 60 * 1000), null);
  });
});

test('set() then get() within TTL returns the cached data', () => {
  withTempDataDir((cache) => {
    cache.load();
    cache.set('wellfound', [{ title: 'x' }]);
    assert.deepEqual(cache.get('wellfound', 6 * 60 * 60 * 1000), [{ title: 'x' }]);
  });
});

test('get() returns null once TTL has elapsed, but getStale() still returns the data', () => {
  withTempDataDir((cache) => {
    cache.load();
    cache.set('wellfound', [{ title: 'x' }]);
    assert.equal(cache.get('wellfound', -1), null);
    assert.deepEqual(cache.getStale('wellfound'), [{ title: 'x' }]);
  });
});
