const test = require('node:test');
const assert = require('node:assert/strict');

test('legacyAdapters exposes remotive and hn with the discovery adapter contract', async () => {
  delete require.cache[require.resolve('./remotive')];
  delete require.cache[require.resolve('./index')];
  const path = require('path');
  const Module = require('module');
  const originalRequire = Module.prototype.require;
  const remotiveStub = { searchRemotive: async () => [{ name: 'Acme', title: 'Android Intern', jobUrl: 'https://acme.com/jobs/1' }] };
  Module.prototype.require = function (id) {
    if (id === './remotive') return remotiveStub;
    return originalRequire.apply(this, arguments);
  };
  try {
    const { legacyAdapters } = require('./index');
    const remotiveAdapter = legacyAdapters.find((a) => a.id === 'remotive');
    assert.ok(remotiveAdapter);
    const postings = await remotiveAdapter.fetchPostings({});
    assert.equal(postings.length, 1);
    assert.equal(postings[0].companyName, 'Acme');
  } finally {
    Module.prototype.require = originalRequire;
    delete require.cache[require.resolve('./index')];
  }
});
