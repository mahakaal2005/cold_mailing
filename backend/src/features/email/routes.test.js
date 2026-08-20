// backend/src/features/email/routes.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const express = require('express');

test('POST /bulk-send delegates to bulkSend and returns its summary', async () => {
  const Module = require('module');
  const originalRequire = Module.prototype.require;
  Module.prototype.require = function (id) {
    if (id === './sendBulk') return { bulkSend: async () => ({ attempted: 1, skippedNoEmail: 0, capped: 0, sent: 1 }) };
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
      const data = JSON.stringify({ postingIds: ['p1'], dryRun: true });
      const r = http.request(
        { port, method: 'POST', path: '/bulk-send', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } },
        (res) => {
          let chunks = '';
          res.on('data', (c) => (chunks += c));
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(chunks) }));
        }
      );
      r.on('error', reject);
      r.write(data);
      r.end();
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.sent, 1);
  } finally {
    server.close();
  }
});

test('POST /bulk-send with no postingIds returns 400', async () => {
  delete require.cache[require.resolve('./routes')];
  const routes = require('./routes');
  const app = express();
  app.use(express.json());
  app.use('/', routes);
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const result = await new Promise((resolve, reject) => {
      const data = JSON.stringify({});
      const r = http.request(
        { port, method: 'POST', path: '/bulk-send', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } },
        (res) => {
          let chunks = '';
          res.on('data', (c) => (chunks += c));
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(chunks) }));
        }
      );
      r.on('error', reject);
      r.write(data);
      r.end();
    });
    assert.equal(result.status, 400);
  } finally {
    server.close();
  }
});
