const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const express = require('express');

test('POST /run invokes runDiscovery and returns its result', async () => {
  const Module = require('module');
  const originalRequire = Module.prototype.require;
  Module.prototype.require = function (id) {
    if (id === './service') return { runDiscovery: async () => ({ total: 3, perAdapter: {} }) };
    return originalRequire.apply(this, arguments);
  };
  delete require.cache[require.resolve('./routes')];
  const routes = require('./routes');
  Module.prototype.require = originalRequire;

  const app = express();
  app.use(express.json());
  app.use('/', routes);
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const result = await new Promise((resolve, reject) => {
      const r = http.request({ port, method: 'POST', path: '/run' }, (res) => {
        let chunks = '';
        res.on('data', (c) => (chunks += c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(chunks) }));
      });
      r.on('error', reject);
      r.end();
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.total, 3);
  } finally {
    server.close();
  }
});
