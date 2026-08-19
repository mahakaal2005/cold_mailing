const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');

function withApp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'postings-routes-'));
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  delete require.cache[require.resolve('./store')];
  delete require.cache[require.resolve('./routes')];
  const store = require('./store');
  const routes = require('./routes');
  store.load();
  const app = express();
  app.use(express.json());
  app.use('/', routes);
  const server = app.listen(0);
  const { port } = server.address();
  return fn({ store, port }).finally(() => {
    server.close();
    process.env.DATA_DIR = prev;
  });
}

function req(port, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request(
      { port, method, path, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} },
      (res) => {
        let chunks = '';
        res.on('data', (c) => (chunks += c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(chunks || '{}') }));
      }
    );
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

test('GET / lists postings, PATCH /:id updates status', async () => {
  await withApp(async ({ store, port }) => {
    const p = store.upsert({ dedupeKey: 'a::b', companyName: 'Acme', title: 'Intern' });
    const list = await req(port, 'GET', '/');
    assert.equal(list.status, 200);
    assert.equal(list.body.postings.length, 1);

    const patch = await req(port, 'PATCH', `/${p.id}`, { status: 'applied' });
    assert.equal(patch.status, 200);
    assert.equal(patch.body.posting.status, 'applied');
  });
});

test('PATCH /:id with an unknown status returns 400', async () => {
  await withApp(async ({ store, port }) => {
    const p = store.upsert({ dedupeKey: 'a::b', companyName: 'Acme', title: 'Intern' });
    const patch = await req(port, 'PATCH', `/${p.id}`, { status: 'bogus' });
    assert.equal(patch.status, 400);
  });
});
