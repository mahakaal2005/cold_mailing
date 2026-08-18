# Remote Jobs Dashboard — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a posting-level remote-jobs dashboard (React + Node) that discovers postings from multiple sources (existing scrapers + new feed/Firecrawl adapters), lets the user manually mark postings "applied," and bulk cold-emails resolved companies under a daily cap — all on a feature-based, MVI-inspired modular architecture.

**Architecture:** Backend restructures from flat `routes/`+`research/` into `features/{discovery,postings,companies,email}`, each exposing only `service.js`+`routes.js` (adapters/store stay private to the feature). Frontend gets a matching `features/postings` module with a reducer-driven Intent→State→View flow. Existing scrapers, mailer, and settings are migrated/reused, not rewritten.

**Tech Stack:** Node.js/Express (CommonJS), Node's built-in test runner (`node --test`), React + Vite + TypeScript, Firecrawl REST API (`api.firecrawl.dev`), existing SMTP/Hunter.io/Kickbox integrations.

**Spec:** `docs/superpowers/specs/2026-08-18-remote-jobs-dashboard-design.md`

## Global Constraints

- Pipeline entity is the **posting**, not the company (spec §Scope & data model). A company is a lightweight domain-keyed reference; email resolution runs once per domain.
- Bulk cold-email daily cap: **default 45, configurable range 40–50** (spec §Scope & data model, §Global constraints from user).
- Firecrawl budget: 20,000 credits available; every Firecrawl-backed adapter must cache successful results with a **6h TTL** (spec §Architecture).
- Feature modules expose only `service.js` + `routes.js` publicly; adapters/store are private to the feature (spec §Architecture).
- Existing scrapers, mailer (`mailer.js`), and settings/auth are reused — migrated into the new structure, not rewritten (spec §Architecture, §Deferred).
- Excluded from Phase 1: freelance/gig marketplaces and LinkedIn (spec §Architecture).
- Per-adapter/per-source failures must never block the rest of a discovery run (spec §Error handling).
- Companies with no resolvable email are excluded from bulk send but stay visible/trackable, not silently dropped (spec §Error handling).

---

## File Structure

```
backend/src/
  shared/
    store/
      jsonStore.js            # generic persisted JSON-file store primitive
      jsonStore.test.js
  features/
    postings/
      store.js                 # posting-level persistence (list/get/upsert/setStatus)
      store.test.js
      routes.js                # GET /, PATCH /:id
      routes.test.js
    companies/
      store.js                 # domain-keyed company persistence
      resolveEmail.js           # Hunter.io + MX-guess resolution (ported from research/util.js)
      resolveEmail.test.js
      service.js                # ensureCompanyWithEmail: resolves once per domain, 24h TTL
      service.test.js
    discovery/
      normalize.js              # raw source item -> canonical Posting DTO + dedupeKey
      normalize.test.js
      dedupe.js                 # collapse postings sharing a dedupeKey
      dedupe.test.js
      cache.js                  # TTL cache for Firecrawl-backed adapters
      adapters/
        weworkremotely.js        # feed/RSS adapter (new)
        weworkremotely.test.js
        wellfound.js              # Firecrawl adapter (new)
        wellfound.test.js
        legacy/
          remotive.js             # moved from research/remotive.js, unchanged
          hn.js                   # moved from research/hn.js, unchanged
          index.js                 # wraps remotive.js + hn.js in the adapter contract
          index.test.js
      service.js                 # orchestrates all adapters in parallel, ingests results
      service.test.js
      routes.js                  # GET /sources, POST /run
    email/
      sendBulk.js                # posting-level bulk send: daily cap, dry-run, unresolved-email skip
      sendBulk.test.js
      routes.js                  # POST /bulk-send
  store.js                      # MODIFY: add settings.sending.dailyCap default 45, settings.search.firecrawlApiKey
  server.js                     # MODIFY: mount new feature routers alongside legacy ones
  package.json                  # MODIFY: add "test" script

frontend/src/
  shared/
    state/
      createFeatureStore.ts     # generic Intent->reducer->State->View store helper
  features/
    postings/
      api.ts                     # fetch wrappers for postings/discovery/email endpoints
      state.ts                    # PostingsState, PostingsIntent, reducer
      Dashboard.tsx                # the unified dashboard page (Screen 1 from wireframes)
  App.tsx                        # MODIFY: add /dashboard route + nav entry
```

---

## Task 1: Extract existing codebase and initialize version control

**Files:**
- Create: `backend/`, `frontend/`, `package.json`, `start.sh`, `.gitignore` (from `workspace.zip`)

**Interfaces:**
- Produces: a working copy of the existing "Internship Radar" app at the project root, under git, as the base every later task modifies.

- [ ] **Step 1: Extract the archive**

```bash
cd /mnt/shared_space/dev/tools/cold_mailing
unzip -o workspace.zip
mv workspace/* workspace/.gitignore .
rmdir workspace
```

- [ ] **Step 2: Verify the existing app installs and boots**

Run: `npm install && npm run dev:backend &` then `curl -s http://localhost:3001/api/health`
Expected: `{"ok":true,...}` — confirms the extracted code is intact before we build on it. Stop the background process afterward (`kill %1`).

- [ ] **Step 3: Initialize git and commit the baseline**

```bash
git init
git add -A
git commit -m "chore: import existing Internship Radar baseline from workspace.zip"
```

---

## Task 2: Backend test runner + new settings fields

**Files:**
- Modify: `backend/package.json`
- Modify: `backend/src/store.js`
- Test: `backend/src/store.test.js`

**Interfaces:**
- Produces: `npm test` (in `backend/`) running `node --test`; `DEFAULT_SETTINGS.sending.dailyCap === 45`; `DEFAULT_SETTINGS.search.firecrawlApiKey === ''`.

- [ ] **Step 1: Write the failing test**

```js
// backend/src/store.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_SETTINGS } = require('./store');

test('default daily cap is 45', () => {
  assert.equal(DEFAULT_SETTINGS.sending.dailyCap, 45);
});

test('default settings include an empty firecrawlApiKey slot', () => {
  assert.equal(DEFAULT_SETTINGS.search.firecrawlApiKey, '');
});
```

- [ ] **Step 2: Add the test script and run to verify it fails**

Edit `backend/package.json` scripts:
```json
"scripts": {
  "dev": "node src/server.js",
  "start": "node src/server.js",
  "test": "node --test src/**/*.test.js"
}
```

Run: `cd backend && npm test`
Expected: FAIL — `dailyCap` is `40`, `firecrawlApiKey` is `undefined`.

- [ ] **Step 3: Update settings defaults**

In `backend/src/store.js`, change:
```js
  sending: {
    delayMs: 15000,
    dryRun: true,
    dailyCap: 45
  },
```
and:
```js
  search: {
    serpApiKey: '',
    tavilyKey: '',
    hunterKey: '',
    kickboxKey: '',
    firecrawlApiKey: '',
    remoteOnly: true,
    maxResults: 30
  },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/package.json backend/src/store.js backend/src/store.test.js
git commit -m "chore: add test runner, raise daily cap default to 45, add firecrawlApiKey setting"
```

---

## Task 3: Shared JSON store primitive

**Files:**
- Create: `backend/src/shared/store/jsonStore.js`
- Test: `backend/src/shared/store/jsonStore.test.js`

**Interfaces:**
- Produces: `createJsonStore({ getFile, defaultData }) -> { load(), persist(), getData() }`, used by every feature's `store.js` from here on.

- [ ] **Step 1: Write the failing test**

```js
// backend/src/shared/store/jsonStore.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- src/shared/store/jsonStore.test.js`
Expected: FAIL with "Cannot find module './jsonStore'"

- [ ] **Step 3: Write the implementation**

```js
// backend/src/shared/store/jsonStore.js
const fs = require('fs');
const path = require('path');

function createJsonStore({ getFile, defaultData }) {
  let data = null;
  let writeQueue = Promise.resolve();

  function ensureDir(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }

  function load() {
    const file = getFile();
    ensureDir(file);
    if (fs.existsSync(file)) {
      try {
        data = { ...defaultData(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
      } catch (e) {
        console.error(`[jsonStore] ${file} is corrupted:`, e.message);
        const backup = `${file}.corrupt-${Date.now()}`;
        try {
          fs.renameSync(file, backup);
        } catch (e2) {
          console.error('[jsonStore] could not back up corrupted file', e2.message);
        }
        data = defaultData();
      }
    } else {
      data = defaultData();
    }
    return data;
  }

  function persist() {
    writeQueue = writeQueue.then(
      () =>
        new Promise((resolve) => {
          try {
            const file = getFile();
            ensureDir(file);
            const tmp = `${file}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
            fs.renameSync(tmp, file);
          } catch (e) {
            console.error('[jsonStore] persist failed', e.message);
          }
          resolve();
        })
    );
    return writeQueue;
  }

  function getData() {
    return data;
  }

  return { load, persist, getData };
}

module.exports = { createJsonStore };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/shared/store/jsonStore.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/shared/store/jsonStore.js backend/src/shared/store/jsonStore.test.js
git commit -m "feat: add generic JSON store primitive for feature modules"
```

---

## Task 4: Postings feature store

**Files:**
- Create: `backend/src/features/postings/store.js`
- Test: `backend/src/features/postings/store.test.js`

**Interfaces:**
- Consumes: `createJsonStore` from `shared/store/jsonStore.js` (Task 3).
- Produces: `{ load(), list({status, source, q}), get(id), upsert(posting), setStatus(id, status), persist(), STATUSES }`. `upsert` takes a posting shape with a required `dedupeKey` field and merges into an existing posting sharing that key, or creates a new one with `id`, `status: 'new'`, `discoveredAt`, `lastEmailAt: null`. This is what Task 9 (discovery service) and Task 11 (postings routes) call.

- [ ] **Step 1: Write the failing test**

```js
// backend/src/features/postings/store.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- src/features/postings/store.test.js`
Expected: FAIL with "Cannot find module './store'"

- [ ] **Step 3: Write the implementation**

```js
// backend/src/features/postings/store.js
const path = require('path');
const { randomUUID } = require('crypto');
const { createJsonStore } = require('../../shared/store/jsonStore');

const STATUSES = ['new', 'applied', 'emailed', 'replied', 'rejected'];

function getFile() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', '..', 'data');
  return path.join(DATA_DIR, 'postings.json');
}

const store = createJsonStore({ getFile, defaultData: () => ({ postings: [] }) });

function load() {
  return store.load();
}

function list({ status, source, q } = {}) {
  let out = store.getData().postings.slice();
  if (status) out = out.filter((p) => p.status === status);
  if (source) out = out.filter((p) => p.source === source);
  if (q) {
    const s = q.toLowerCase();
    out = out.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(s) ||
        (p.companyName || '').toLowerCase().includes(s) ||
        (p.tags || []).some((t) => t.toLowerCase().includes(s)) ||
        (p.stack || []).some((t) => t.toLowerCase().includes(s))
    );
  }
  return out;
}

function get(id) {
  return store.getData().postings.find((p) => p.id === id) || null;
}

function upsert(posting) {
  if (!posting.dedupeKey) throw new Error('upsert requires a dedupeKey');
  const data = store.getData();
  const existing = data.postings.find((p) => p.dedupeKey === posting.dedupeKey);
  if (existing) {
    const { id, status, discoveredAt, lastEmailAt, ...rest } = posting;
    Object.assign(existing, rest);
    return existing;
  }
  const created = {
    id: randomUUID(),
    status: 'new',
    discoveredAt: new Date().toISOString(),
    lastEmailAt: null,
    ...posting
  };
  data.postings.push(created);
  return created;
}

function setStatus(id, status) {
  if (!STATUSES.includes(status)) throw new Error(`Invalid posting status: ${status}`);
  const posting = get(id);
  if (!posting) throw new Error(`Posting not found: ${id}`);
  posting.status = status;
  if (status === 'emailed') posting.lastEmailAt = new Date().toISOString();
  return posting;
}

function persist() {
  return store.persist();
}

module.exports = { load, list, get, upsert, setStatus, persist, STATUSES };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/postings/store.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/postings/store.js backend/src/features/postings/store.test.js
git commit -m "feat: add posting-level store with dedupe-key upsert"
```

---

## Task 5: Companies feature — store + email resolution

**Files:**
- Create: `backend/src/features/companies/store.js`
- Create: `backend/src/features/companies/resolveEmail.js`
- Test: `backend/src/features/companies/store.test.js`
- Test: `backend/src/features/companies/resolveEmail.test.js`

**Interfaces:**
- Consumes: `createJsonStore` (Task 3).
- Produces: `store: { load(), findByDomain(domain), getById(id), upsert({name, domain}), setEmails(id, {verified, guessed}), persist() }`. `resolveEmail: { resolveEmailForDomain(domain, {hunterKey, fetchImpl, resolveMx}) -> {verified: string[], guessed: string[]} }`. Both consumed by Task 6's `service.js`; `getById` is also consumed directly by Task 14's `email/routes.js`.

- [ ] **Step 1: Write the failing tests**

```js
// backend/src/features/companies/store.test.js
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

test('getById returns the company or null', () => {
  withTempDataDir((store) => {
    store.load();
    const c = store.upsert({ name: 'Acme', domain: 'acme.com' });
    assert.equal(store.getById(c.id)?.name, 'Acme');
    assert.equal(store.getById('missing'), null);
  });
});
```

```js
// backend/src/features/companies/resolveEmail.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveEmailForDomain } = require('./resolveEmail');

test('returns Hunter.io verified emails when hunterKey is set', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ data: { emails: [{ value: 'jane@acme.com', type: 'personal' }] } })
  });
  const { verified, guessed } = await resolveEmailForDomain('acme.com', { hunterKey: 'k', fetchImpl });
  assert.deepEqual(verified, ['jane@acme.com']);
  assert.deepEqual(guessed, []);
});

test('falls back to prefix guesses when MX resolves and no verified emails found', async () => {
  const resolveMx = async () => [{ exchange: 'mx.acme.com', priority: 10 }];
  const { verified, guessed } = await resolveEmailForDomain('acme.com', { resolveMx });
  assert.deepEqual(verified, []);
  assert.ok(guessed.includes('careers@acme.com'));
  assert.ok(guessed.includes('hr@acme.com'));
});

test('returns nothing when the domain has no MX record and no Hunter key', async () => {
  const resolveMx = async () => {
    throw new Error('no MX');
  };
  const { verified, guessed } = await resolveEmailForDomain('nomail.example', { resolveMx });
  assert.deepEqual(verified, []);
  assert.deepEqual(guessed, []);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npm test -- src/features/companies/store.test.js src/features/companies/resolveEmail.test.js`
Expected: FAIL — modules don't exist yet

- [ ] **Step 3: Write the implementations**

```js
// backend/src/features/companies/store.js
const path = require('path');
const { randomUUID } = require('crypto');
const { createJsonStore } = require('../../shared/store/jsonStore');

function getFile() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', '..', 'data');
  return path.join(DATA_DIR, 'companies.json');
}

const store = createJsonStore({ getFile, defaultData: () => ({ companies: [] }) });

function load() {
  return store.load();
}

function findByDomain(domain) {
  const d = (domain || '').toLowerCase();
  return store.getData().companies.find((c) => c.domain === d) || null;
}

function upsert({ name, domain }) {
  const d = (domain || '').toLowerCase();
  let company = findByDomain(d);
  if (company) {
    if (name && company.name === 'Unknown') company.name = name;
    return company;
  }
  company = {
    id: randomUUID(),
    name: name || d || 'Unknown',
    domain: d,
    verifiedEmails: [],
    guessedEmails: [],
    emailResolvedAt: null
  };
  store.getData().companies.push(company);
  return company;
}

function setEmails(id, { verified, guessed }) {
  const company = store.getData().companies.find((c) => c.id === id);
  if (!company) throw new Error(`Company not found: ${id}`);
  company.verifiedEmails = verified;
  company.guessedEmails = guessed;
  company.emailResolvedAt = new Date().toISOString();
  return company;
}

function persist() {
  return store.persist();
}

function getById(id) {
  return store.getData().companies.find((c) => c.id === id) || null;
}

module.exports = { load, findByDomain, getById, upsert, setEmails, persist };
```

```js
// backend/src/features/companies/resolveEmail.js
const dns = require('dns').promises;

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const GUESS_PREFIXES = ['careers', 'hr', 'jobs', 'recruiting', 'talent', 'hiring'];

async function checkMx(domain, resolveMx) {
  try {
    const result = await Promise.race([
      resolveMx(domain),
      new Promise((_, rej) => setTimeout(() => rej(new Error('MX lookup timed out')), 5000))
    ]);
    return Array.isArray(result) && result.length > 0;
  } catch {
    return false;
  }
}

async function resolveEmailForDomain(domain, { hunterKey, fetchImpl = fetch, resolveMx = dns.resolveMx } = {}) {
  const d = (domain || '').toLowerCase().replace(/^www\./, '');
  const verified = [];
  const guessed = [];
  const seen = new Set();
  const pushVerified = (e) => {
    const v = (e || '').trim().toLowerCase();
    if (v && EMAIL_RE.test(v) && !seen.has(v)) {
      seen.add(v);
      verified.push(v);
    }
  };
  const pushGuessed = (e) => {
    const v = (e || '').trim().toLowerCase();
    if (v && EMAIL_RE.test(v) && !seen.has(v)) {
      seen.add(v);
      guessed.push(v);
    }
  };

  if (!d) return { verified, guessed };

  if (hunterKey) {
    try {
      const r = await fetchImpl(
        `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(d)}&api_key=${encodeURIComponent(hunterKey)}&limit=10`,
        { signal: AbortSignal.timeout(15000) }
      );
      const data = await r.json();
      const emails = (data && data.data && data.data.emails) || [];
      for (const e of emails) {
        if (e.type === 'personal' || e.type === 'generic') pushVerified(e.value);
      }
    } catch (e) {
      console.error('[resolveEmail] hunter lookup failed', e.message);
    }
  }

  if (verified.length === 0) {
    const accepted = await checkMx(d, resolveMx);
    if (accepted) GUESS_PREFIXES.forEach((p) => pushGuessed(`${p}@${d}`));
  }

  return { verified, guessed };
}

module.exports = { resolveEmailForDomain, checkMx, EMAIL_RE, GUESS_PREFIXES };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/companies/store.test.js src/features/companies/resolveEmail.test.js`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/companies/store.js backend/src/features/companies/resolveEmail.js backend/src/features/companies/store.test.js backend/src/features/companies/resolveEmail.test.js
git commit -m "feat: add companies store and domain email resolution (ported from research/util.js)"
```

---

## Task 6: Companies service — resolve-once-per-domain

**Files:**
- Create: `backend/src/features/companies/service.js`
- Test: `backend/src/features/companies/service.test.js`

**Interfaces:**
- Consumes: `store.js` and `resolveEmail.js` (Task 5).
- Produces: `ensureCompanyWithEmail({name, domain}, {hunterKey, deps}) -> Company`. This is the only companies-feature function Task 9 (discovery service) and Task 10 (email sendBulk) call — it's the feature's public surface alongside `routes.js` (not needed in Phase 1, companies have no dedicated UI yet).

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- src/features/companies/service.test.js`
Expected: FAIL with "Cannot find module './service'"

- [ ] **Step 3: Write the implementation**

```js
// backend/src/features/companies/service.js
const store = require('./store');
const { resolveEmailForDomain } = require('./resolveEmail');

const RESOLVE_TTL_MS = 24 * 60 * 60 * 1000;

function isStale(company) {
  if (!company.emailResolvedAt) return true;
  return Date.now() - new Date(company.emailResolvedAt).getTime() > RESOLVE_TTL_MS;
}

async function ensureCompanyWithEmail({ name, domain }, { hunterKey, deps } = {}) {
  const d = (domain || '').toLowerCase();
  let company = store.upsert({ name, domain: d });
  if (!d) return company;
  if (isStale(company)) {
    const { verified, guessed } = await resolveEmailForDomain(d, { hunterKey, ...(deps || {}) });
    company = store.setEmails(company.id, { verified, guessed });
  }
  return company;
}

module.exports = { ensureCompanyWithEmail, isStale, RESOLVE_TTL_MS };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/companies/service.test.js`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/companies/service.js backend/src/features/companies/service.test.js
git commit -m "feat: resolve company email once per domain with 24h TTL"
```

---

## Task 7: Discovery normalize + dedupe

**Files:**
- Create: `backend/src/features/discovery/normalize.js`
- Create: `backend/src/features/discovery/dedupe.js`
- Test: `backend/src/features/discovery/normalize.test.js`
- Test: `backend/src/features/discovery/dedupe.test.js`

**Interfaces:**
- Produces: `normalizePosting(raw, source) -> Posting` (canonical shape with `dedupeKey`), `dedupePostings(list) -> Posting[]`. Consumed by every adapter's caller (Task 9's `discovery/service.js`).

- [ ] **Step 1: Write the failing tests**

```js
// backend/src/features/discovery/normalize.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePosting, deriveDomainFromUrl } = require('./normalize');

test('derives domain from applyUrl when domain is not given', () => {
  const p = normalizePosting({ companyName: 'Acme', title: 'Android Intern', applyUrl: 'https://www.acme.com/jobs/1' }, 'weworkremotely');
  assert.equal(p.domain, 'acme.com');
});

test('builds a stable dedupeKey from domain + lowercased title', () => {
  const p = normalizePosting({ companyName: 'Acme', title: 'Android Intern', domain: 'acme.com' }, 'weworkremotely');
  assert.equal(p.dedupeKey, 'acme.com::android intern');
});

test('lowercases and trims tags/stack', () => {
  const p = normalizePosting({ companyName: 'Acme', title: 'X', tags: [' Android ', 'Kotlin'] }, 'src');
  assert.deepEqual(p.tags, ['android', 'kotlin']);
});

test('deriveDomainFromUrl returns empty string for an invalid URL', () => {
  assert.equal(deriveDomainFromUrl('not a url'), '');
});
```

```js
// backend/src/features/discovery/dedupe.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { dedupePostings } = require('./dedupe');

test('collapses postings sharing a dedupeKey, keeping the first', () => {
  const list = [
    { dedupeKey: 'acme.com::android intern', source: 'weworkremotely' },
    { dedupeKey: 'acme.com::android intern', source: 'wellfound' },
    { dedupeKey: 'acme.com::backend intern', source: 'weworkremotely' }
  ];
  const out = dedupePostings(list);
  assert.equal(out.length, 2);
  assert.equal(out[0].source, 'weworkremotely');
});

test('drops entries with no dedupeKey', () => {
  const out = dedupePostings([{ dedupeKey: '' }, { dedupeKey: 'a::b' }]);
  assert.equal(out.length, 1);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npm test -- src/features/discovery/normalize.test.js src/features/discovery/dedupe.test.js`
Expected: FAIL — modules don't exist yet

- [ ] **Step 3: Write the implementations**

```js
// backend/src/features/discovery/normalize.js
function deriveDomainFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function normalizeTag(s) {
  return String(s || '').trim().toLowerCase();
}

function normalizePosting(raw, source) {
  const domain = (raw.domain || deriveDomainFromUrl(raw.applyUrl || raw.listingUrl || raw.website || '')).toLowerCase();
  const companyName = raw.companyName || raw.company || 'Unknown';
  const title = raw.title || 'Untitled role';
  const dedupeKey = `${domain || companyName.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
  return {
    companyName,
    domain,
    title,
    tags: (raw.tags || []).map(normalizeTag).filter(Boolean),
    stack: (raw.stack || []).map(normalizeTag).filter(Boolean),
    type: raw.type || 'unknown',
    source,
    listingUrl: raw.listingUrl || '',
    applyUrl: raw.applyUrl || raw.listingUrl || '',
    location: raw.location || '',
    remote: raw.remote !== false,
    postedAt: raw.postedAt || new Date().toISOString(),
    dedupeKey
  };
}

module.exports = { normalizePosting, deriveDomainFromUrl };
```

```js
// backend/src/features/discovery/dedupe.js
function dedupePostings(list) {
  const seen = new Map();
  for (const p of list) {
    if (!p.dedupeKey) continue;
    if (!seen.has(p.dedupeKey)) seen.set(p.dedupeKey, p);
  }
  return [...seen.values()];
}

module.exports = { dedupePostings };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/discovery/normalize.test.js src/features/discovery/dedupe.test.js`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/discovery/normalize.js backend/src/features/discovery/dedupe.js backend/src/features/discovery/normalize.test.js backend/src/features/discovery/dedupe.test.js
git commit -m "feat: add posting normalization and cross-source dedupe"
```

---

## Task 8: Discovery TTL cache (for Firecrawl-backed adapters)

**Files:**
- Create: `backend/src/features/discovery/cache.js`
- Test: `backend/src/features/discovery/cache.test.js`

**Interfaces:**
- Consumes: `createJsonStore` (Task 3).
- Produces: `{ load(), get(adapterId, ttlMs) -> data|null, getStale(adapterId) -> data|null, set(adapterId, data), persist() }`. Consumed by Task 9's `discovery/service.js` for every Firecrawl-tier adapter.

- [ ] **Step 1: Write the failing test**

```js
// backend/src/features/discovery/cache.test.js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- src/features/discovery/cache.test.js`
Expected: FAIL with "Cannot find module './cache'"

- [ ] **Step 3: Write the implementation**

```js
// backend/src/features/discovery/cache.js
const path = require('path');
const { createJsonStore } = require('../../shared/store/jsonStore');

function getFile() {
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', '..', 'data');
  return path.join(DATA_DIR, 'discovery-cache.json');
}

const store = createJsonStore({ getFile, defaultData: () => ({ entries: {} }) });

function load() {
  return store.load();
}

function get(adapterId, ttlMs) {
  const entry = store.getData().entries[adapterId];
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > ttlMs) return null;
  return entry.data;
}

function getStale(adapterId) {
  const entry = store.getData().entries[adapterId];
  return entry ? entry.data : null;
}

function set(adapterId, data) {
  store.getData().entries[adapterId] = { fetchedAt: Date.now(), data };
}

function persist() {
  return store.persist();
}

module.exports = { load, get, getStale, set, persist };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/discovery/cache.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/discovery/cache.js backend/src/features/discovery/cache.test.js
git commit -m "feat: add TTL cache for Firecrawl-backed discovery adapters"
```

---

## Task 9: Discovery adapters — We Work Remotely (feed) and Wellfound (Firecrawl)

**Files:**
- Create: `backend/src/features/discovery/adapters/weworkremotely.js`
- Create: `backend/src/features/discovery/adapters/wellfound.js`
- Test: `backend/src/features/discovery/adapters/weworkremotely.test.js`
- Test: `backend/src/features/discovery/adapters/wellfound.test.js`

**Interfaces:**
- Every adapter exports `{ id: string, fetchPostings(opts) -> Promise<RawPosting[]> }`, where `RawPosting` is whatever `normalize.js`'s `normalizePosting` accepts. This is the contract Task 10's `discovery/service.js` calls uniformly for every adapter (feed, Firecrawl, or legacy).
- `weworkremotely.fetchPostings({ fetchImpl })`.
- `wellfound.fetchPostings({ apiKey, fetchImpl })` — throws if `apiKey` is missing.

- [ ] **Step 1: Write the failing tests**

```js
// backend/src/features/discovery/adapters/weworkremotely.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchPostings, id } = require('./weworkremotely');

const SAMPLE_RSS = `<?xml version="1.0"?><rss><channel>
<item>
  <title><![CDATA[Acme Robotics: Android Engineer Intern]]></title>
  <link>https://weworkremotely.com/jobs/1-android-engineer-intern</link>
  <pubDate>Mon, 17 Aug 2026 10:00:00 +0000</pubDate>
</item>
<item>
  <title><![CDATA[Backend Developer]]></title>
  <link>https://weworkremotely.com/jobs/2-backend-developer</link>
  <pubDate>Tue, 18 Aug 2026 10:00:00 +0000</pubDate>
</item>
</channel></rss>`;

test('id is weworkremotely', () => {
  assert.equal(id, 'weworkremotely');
});

test('splits "Company: Title" from the feed title and marks internships', async () => {
  const fetchImpl = async () => ({ ok: true, text: async () => SAMPLE_RSS });
  const postings = await fetchPostings({ fetchImpl });
  assert.equal(postings.length, 2);
  assert.equal(postings[0].companyName, 'Acme Robotics');
  assert.equal(postings[0].title, 'Android Engineer Intern');
  assert.equal(postings[0].type, 'internship');
  assert.equal(postings[1].companyName, '');
  assert.equal(postings[1].type, 'full-time');
});

test('throws when the feed responds with a non-OK status', async () => {
  const fetchImpl = async () => ({ ok: false, status: 503 });
  await assert.rejects(() => fetchPostings({ fetchImpl }), /503/);
});
```

```js
// backend/src/features/discovery/adapters/wellfound.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchPostings, id } = require('./wellfound');

test('id is wellfound', () => {
  assert.equal(id, 'wellfound');
});

test('maps Firecrawl extract output to raw postings', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({
      data: {
        extract: {
          postings: [{ title: 'ML Intern', companyName: 'Pangea Labs', applyUrl: 'https://pangealabs.ai/jobs/1', location: 'Remote' }]
        }
      }
    })
  });
  const postings = await fetchPostings({ apiKey: 'fc-key', fetchImpl });
  assert.equal(postings.length, 1);
  assert.equal(postings[0].companyName, 'Pangea Labs');
  assert.equal(postings[0].type, 'internship');
});

test('throws when no apiKey is configured', async () => {
  await assert.rejects(() => fetchPostings({ fetchImpl: async () => ({}) }), /Firecrawl API key/);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npm test -- src/features/discovery/adapters/weworkremotely.test.js src/features/discovery/adapters/wellfound.test.js`
Expected: FAIL — modules don't exist yet

- [ ] **Step 3: Write the implementations**

```js
// backend/src/features/discovery/adapters/weworkremotely.js
const FEED_URL = 'https://weworkremotely.com/categories/remote-programming-jobs.rss';

function extractItems(xml) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml))) {
    const block = m[1];
    const title = ((block.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/) || block.match(/<title>(.*?)<\/title>/) || [, ''])[1] || '').trim();
    const link = ((block.match(/<link>(.*?)<\/link>/) || [, ''])[1] || '').trim();
    const pubDate = ((block.match(/<pubDate>(.*?)<\/pubDate>/) || [, ''])[1] || '').trim();
    items.push({ title, link, pubDate });
  }
  return items;
}

async function fetchPostings({ fetchImpl = fetch } = {}) {
  const res = await fetchImpl(FEED_URL, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`weworkremotely feed returned ${res.status}`);
  const xml = await res.text();
  return extractItems(xml).map((it) => {
    const parts = it.title.split(':');
    const companyName = parts.length > 1 ? parts[0].trim() : '';
    const title = parts.length > 1 ? parts.slice(1).join(':').trim() : it.title;
    return {
      companyName,
      title,
      listingUrl: it.link,
      applyUrl: it.link,
      postedAt: it.pubDate ? new Date(it.pubDate).toISOString() : new Date().toISOString(),
      remote: true,
      type: /intern/i.test(title) ? 'internship' : 'full-time'
    };
  });
}

const id = 'weworkremotely';
module.exports = { id, fetchPostings, extractItems };
```

```js
// backend/src/features/discovery/adapters/wellfound.js
const TARGET_URL = 'https://wellfound.com/jobs';

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    postings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          companyName: { type: 'string' },
          applyUrl: { type: 'string' },
          location: { type: 'string' }
        }
      }
    }
  }
};

async function firecrawlScrape(url, { apiKey, fetchImpl = fetch }) {
  const res = await fetchImpl('https://api.firecrawl.dev/v1/scrape', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ url, formats: ['extract'], extract: { schema: EXTRACT_SCHEMA } }),
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(`firecrawl scrape returned ${res.status}`);
  const data = await res.json();
  return (data && data.data && data.data.extract && data.data.extract.postings) || [];
}

async function fetchPostings({ apiKey, fetchImpl } = {}) {
  if (!apiKey) throw new Error('Firecrawl API key not configured');
  const raw = await firecrawlScrape(TARGET_URL, { apiKey, fetchImpl });
  return raw.map((p) => ({
    companyName: p.companyName || '',
    title: p.title || '',
    applyUrl: p.applyUrl || '',
    listingUrl: p.applyUrl || TARGET_URL,
    location: p.location || '',
    remote: true,
    type: /intern/i.test(p.title || '') ? 'internship' : 'full-time'
  }));
}

const id = 'wellfound';
module.exports = { id, fetchPostings, firecrawlScrape };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/discovery/adapters/weworkremotely.test.js src/features/discovery/adapters/wellfound.test.js`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/discovery/adapters/weworkremotely.js backend/src/features/discovery/adapters/wellfound.js backend/src/features/discovery/adapters/weworkremotely.test.js backend/src/features/discovery/adapters/wellfound.test.js
git commit -m "feat: add weworkremotely (feed) and wellfound (Firecrawl) discovery adapters"
```

---

## Task 10: Legacy adapter migration (Remotive + HN, proving the wrap pattern)

**Files:**
- Create: `backend/src/features/discovery/adapters/legacy/remotive.js` (moved verbatim from `backend/src/research/remotive.js`)
- Create: `backend/src/features/discovery/adapters/legacy/hn.js` (moved verbatim from `backend/src/research/hn.js`)
- Create: `backend/src/features/discovery/adapters/legacy/index.js`
- Test: `backend/src/features/discovery/adapters/legacy/index.test.js`

**Interfaces:**
- Consumes: `searchRemotive(query, opts)` and `searchHackerNews(query, opts)` (existing, unchanged exports from the moved files).
- Produces: `legacyAdapters: Array<{ id, fetchPostings }>` conforming to the same adapter contract as Task 9, so `discovery/service.js` (Task 11) treats legacy and new adapters identically. Establishes the wrap pattern the remaining six legacy scrapers (ATS boards, Internshala, Himalayas, RemoteOK, Jobicy, Arbeitnow) follow in a **follow-up plan** (see Notes at the end of this plan) — not built out individually here.

- [ ] **Step 1: Move the existing scraper files unchanged**

```bash
mkdir -p backend/src/features/discovery/adapters/legacy
git mv backend/src/research/remotive.js backend/src/features/discovery/adapters/legacy/remotive.js
git mv backend/src/research/hn.js backend/src/features/discovery/adapters/legacy/hn.js
```

- [ ] **Step 2: Write the failing test for the wrapper**

```js
// backend/src/features/discovery/adapters/legacy/index.test.js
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
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend && npm test -- src/features/discovery/adapters/legacy/index.test.js`
Expected: FAIL with "Cannot find module './index'"

- [ ] **Step 4: Write the wrapper implementation**

```js
// backend/src/features/discovery/adapters/legacy/index.js
const { searchRemotive } = require('./remotive');
const { searchHackerNews } = require('./hn');

const DEFAULT_QUERY = 'software engineer intern';

function wrap(id, searchFn) {
  return {
    id,
    async fetchPostings({ query = DEFAULT_QUERY, maxResults = 50 } = {}) {
      const found = await searchFn(query, { maxResults });
      return found.map((j) => ({
        companyName: j.name || j.company || '',
        title: j.title || j.jobTitle || '',
        applyUrl: j.jobUrl || j.website || '',
        listingUrl: j.jobUrl || j.website || '',
        location: j.location || '',
        remote: j.remote !== false,
        postedAt: j.postedAt,
        type: /intern/i.test(j.title || '') ? 'internship' : 'full-time'
      }));
    }
  };
}

const legacyAdapters = [wrap('remotive', searchRemotive), wrap('hn', searchHackerNews)];

module.exports = { legacyAdapters };
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npm test -- src/features/discovery/adapters/legacy/index.test.js`
Expected: PASS (1 test)

- [ ] **Step 6: Commit**

```bash
git add backend/src/features/discovery/adapters/legacy backend/src/research/remotive.js backend/src/research/hn.js
git commit -m "feat: migrate remotive+hn scrapers into discovery/adapters/legacy, proving the wrap pattern"
```

---

## Task 11: Discovery service — orchestration

**Files:**
- Create: `backend/src/features/discovery/service.js`
- Test: `backend/src/features/discovery/service.test.js`

**Interfaces:**
- Consumes: adapter contract from Tasks 9–10, `normalizePosting`/`dedupePostings` (Task 7), `cache.js` (Task 8), `postings/store.js` (Task 4), `companies/service.ensureCompanyWithEmail` (Task 6).
- Produces: `runDiscovery({ settings }) -> { total, perAdapter: {id: {count, error, cached}} }`. This is what Task 12's `routes.js` calls for `POST /run`.

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- src/features/discovery/service.test.js`
Expected: FAIL with "Cannot find module './service'"

- [ ] **Step 3: Write the implementation**

```js
// backend/src/features/discovery/service.js
const { normalizePosting } = require('./normalize');
const { dedupePostings } = require('./dedupe');
const postingsStore = require('../postings/store');
const { ensureCompanyWithEmail } = require('../companies/service');
const cache = require('./cache');

const FIRECRAWL_TTL_MS = 6 * 60 * 60 * 1000;
const FIRECRAWL_ADAPTER_IDS = new Set(['wellfound']);

async function runAdapter(adapter, settings) {
  if (FIRECRAWL_ADAPTER_IDS.has(adapter.id)) {
    const cached = cache.get(adapter.id, FIRECRAWL_TTL_MS);
    if (cached) return { raw: cached, cached: true };
    try {
      const raw = await adapter.fetchPostings({ apiKey: settings.firecrawlApiKey });
      cache.set(adapter.id, raw);
      return { raw, cached: false };
    } catch (e) {
      const stale = cache.getStale(adapter.id);
      if (stale) return { raw: stale, cached: true, staleFallback: true };
      throw e;
    }
  }
  const raw = await adapter.fetchPostings({});
  return { raw, cached: false };
}

async function runDiscovery({ adapters, settings = {} } = {}) {
  const perAdapter = {};
  const allNormalized = [];

  await Promise.all(
    adapters.map(async (adapter) => {
      try {
        const { raw, cached } = await runAdapter(adapter, settings);
        const normalized = raw.map((r) => normalizePosting(r, adapter.id));
        allNormalized.push(...normalized);
        perAdapter[adapter.id] = { count: normalized.length, cached, error: null };
      } catch (e) {
        perAdapter[adapter.id] = { count: 0, cached: false, error: e.message };
      }
    })
  );

  const deduped = dedupePostings(allNormalized);

  for (const posting of deduped) {
    const company = await ensureCompanyWithEmail(
      { name: posting.companyName, domain: posting.domain },
      { hunterKey: settings.hunterKey }
    );
    postingsStore.upsert({ ...posting, companyId: company.id });
  }
  await postingsStore.persist();
  await cache.persist();

  return { total: deduped.length, perAdapter };
}

module.exports = { runDiscovery };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/discovery/service.test.js`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/discovery/service.js backend/src/features/discovery/service.test.js
git commit -m "feat: add discovery orchestration service with per-adapter isolation and TTL caching"
```

---

## Task 12: Discovery + postings routes

**Files:**
- Create: `backend/src/features/discovery/routes.js`
- Create: `backend/src/features/postings/routes.js`
- Test: `backend/src/features/discovery/routes.test.js`
- Test: `backend/src/features/postings/routes.test.js`

**Interfaces:**
- Consumes: `runDiscovery` (Task 11), `postings/store.js` (Task 4).
- Produces: mountable Express routers — `GET /run` (discovery), `POST /run`; `GET /`, `PATCH /:id` (postings). Consumed by Task 15 (`server.js` wiring).

- [ ] **Step 1: Write the failing tests**

```js
// backend/src/features/postings/routes.test.js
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
```

```js
// backend/src/features/discovery/routes.test.js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npm test -- src/features/postings/routes.test.js src/features/discovery/routes.test.js`
Expected: FAIL — modules don't exist yet

- [ ] **Step 3: Write the implementations**

```js
// backend/src/features/postings/routes.js
const router = require('express').Router();
const store = require('./store');

router.get('/', (req, res) => {
  const { status, source, q } = req.query;
  res.json({ postings: store.list({ status, source, q }) });
});

router.patch('/:id', async (req, res) => {
  try {
    const posting = store.setStatus(req.params.id, req.body.status);
    await store.persist();
    res.json({ posting });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
```

```js
// backend/src/features/discovery/routes.js
const router = require('express').Router();

router.post('/run', async (req, res) => {
  try {
    const { runDiscovery } = require('./service');
    const { getDb } = require('../../store');
    const { legacyAdapters } = require('./adapters/legacy');
    const weworkremotely = require('./adapters/weworkremotely');
    const wellfound = require('./adapters/wellfound');
    const settings = getDb().settings.search;
    const result = await runDiscovery({
      adapters: [...legacyAdapters, weworkremotely, wellfound],
      settings: { hunterKey: settings.hunterKey, firecrawlApiKey: settings.firecrawlApiKey }
    });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/postings/routes.test.js src/features/discovery/routes.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/postings/routes.js backend/src/features/discovery/routes.js backend/src/features/postings/routes.test.js backend/src/features/discovery/routes.test.js
git commit -m "feat: add postings and discovery HTTP routes"
```

---

## Task 13: Email feature — posting-level bulk send with daily cap

**Files:**
- Create: `backend/src/features/email/sendBulk.js`
- Test: `backend/src/features/email/sendBulk.test.js`

**Interfaces:**
- Consumes: `postings/store.js` (Task 4), `companies/store.findByDomain` (Task 5), existing `mailer.js` (`sanitizeEmail`, `renderTemplate`, `buildTransport` — unchanged, spec §Architecture).
- Produces: `bulkSend({ postingIds, dryRun, dailyCap, sentToday, deps }) -> { attempted, skippedNoEmail, capped, sent }`. Consumed by Task 14's `routes.js`.

- [ ] **Step 1: Write the failing test**

```js
// backend/src/features/email/sendBulk.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { bulkSend } = require('./sendBulk');

function fakePosting(id, companyId) {
  return { id, companyId, companyName: 'Acme', title: 'Intern', status: 'new' };
}

test('skips postings whose company has no resolvable email', async () => {
  const postings = [fakePosting('p1', 'c1')];
  const companies = { c1: { verifiedEmails: [], guessedEmails: [] } };
  const result = await bulkSend({
    postingIds: ['p1'],
    dryRun: true,
    dailyCap: 45,
    sentToday: 0,
    deps: {
      getPosting: (id) => postings.find((p) => p.id === id),
      getCompany: (id) => companies[id],
      setStatus: () => {},
      sendOne: async () => {}
    }
  });
  assert.equal(result.attempted, 0);
  assert.equal(result.skippedNoEmail, 1);
});

test('stops queuing sends once the daily cap would be exceeded', async () => {
  const postings = [fakePosting('p1', 'c1'), fakePosting('p2', 'c1')];
  const companies = { c1: { verifiedEmails: ['a@acme.com'], guessedEmails: [] } };
  let sent = 0;
  const result = await bulkSend({
    postingIds: ['p1', 'p2'],
    dryRun: false,
    dailyCap: 1,
    sentToday: 1,
    deps: {
      getPosting: (id) => postings.find((p) => p.id === id),
      getCompany: (id) => companies[id],
      setStatus: () => {},
      sendOne: async () => {
        sent++;
      }
    }
  });
  assert.equal(sent, 0);
  assert.equal(result.capped, 2);
});

test('marks eligible postings emailed after a successful send', async () => {
  const postings = [fakePosting('p1', 'c1')];
  const companies = { c1: { verifiedEmails: ['a@acme.com'], guessedEmails: [] } };
  const statuses = [];
  const result = await bulkSend({
    postingIds: ['p1'],
    dryRun: false,
    dailyCap: 45,
    sentToday: 0,
    deps: {
      getPosting: (id) => postings.find((p) => p.id === id),
      getCompany: (id) => companies[id],
      setStatus: (id, status) => statuses.push([id, status]),
      sendOne: async () => {}
    }
  });
  assert.equal(result.sent, 1);
  assert.deepEqual(statuses, [['p1', 'emailed']]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- src/features/email/sendBulk.test.js`
Expected: FAIL with "Cannot find module './sendBulk'"

- [ ] **Step 3: Write the implementation**

```js
// backend/src/features/email/sendBulk.js
function bestEmail(company) {
  if (!company) return null;
  return (company.verifiedEmails && company.verifiedEmails[0]) || (company.guessedEmails && company.guessedEmails[0]) || null;
}

async function bulkSend({ postingIds, dryRun, dailyCap, sentToday, deps }) {
  const { getPosting, getCompany, setStatus, sendOne } = deps;

  let attempted = 0;
  let skippedNoEmail = 0;
  let capped = 0;
  let sent = 0;
  let budget = Math.max(0, dailyCap - sentToday);

  for (const postingId of postingIds) {
    const posting = getPosting(postingId);
    if (!posting) continue;
    const company = getCompany(posting.companyId);
    const email = bestEmail(company);
    if (!email) {
      skippedNoEmail++;
      continue;
    }
    attempted++;
    if (!dryRun && budget <= 0) {
      capped++;
      continue;
    }
    await sendOne({ posting, company, email });
    if (!dryRun) {
      budget--;
      setStatus(postingId, 'emailed');
    }
    sent++;
  }

  return { attempted, skippedNoEmail, capped, sent };
}

module.exports = { bulkSend, bestEmail };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/email/sendBulk.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/email/sendBulk.js backend/src/features/email/sendBulk.test.js
git commit -m "feat: add posting-level bulk send with daily-cap enforcement and no-email skip"
```

---

## Task 14: Email routes

**Files:**
- Create: `backend/src/features/email/routes.js`
- Test: `backend/src/features/email/routes.test.js`

**Interfaces:**
- Consumes: `bulkSend` (Task 13), `postings/store.js` (Task 4), `companies/store.js` (Task 5), existing `mailer.js` (`buildTransport`, `sanitizeEmail`, `renderTemplate`).
- Produces: `POST /bulk-send` — mounted at `/api/email` in Task 15.

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npm test -- src/features/email/routes.test.js`
Expected: FAIL with "Cannot find module './routes'"

- [ ] **Step 3: Write the implementation**

```js
// backend/src/features/email/routes.js
const router = require('express').Router();
const { randomUUID } = require('crypto');
const postingsStore = require('../postings/store');
const companiesStore = require('../companies/store');
const { getDb } = require('../../store');
const { buildTransport, sanitizeEmail, renderTemplate } = require('../../mailer');

function sentTodayCount() {
  const today = new Date().toISOString().slice(0, 10);
  let n = 0;
  for (const p of postingsStore.list()) {
    if (p.status === 'emailed' && p.lastEmailAt && p.lastEmailAt.slice(0, 10) === today) n++;
  }
  return n;
}

router.post('/bulk-send', async (req, res) => {
  try {
    const { postingIds, dryRun } = req.body || {};
    if (!Array.isArray(postingIds) || postingIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one posting' });
    }
    const { bulkSend } = require('./sendBulk');
    const db = getDb();
    const dailyCap = Number(db.settings.sending.dailyCap) || 45;
    const smtp = db.settings.smtp;
    const isDryRun = dryRun !== undefined ? dryRun : db.settings.sending.dryRun;
    const transport = isDryRun ? null : buildTransport(smtp);

    const result = await bulkSend({
      postingIds,
      dryRun: isDryRun,
      dailyCap,
      sentToday: sentTodayCount(),
      deps: {
        getPosting: (id) => postingsStore.get(id),
        getCompany: (id) => companiesStore.getById(id),
        setStatus: (id, status) => postingsStore.setStatus(id, status),
        sendOne: async ({ posting, email }) => {
          if (isDryRun) return;
          const to = sanitizeEmail(email);
          if (!to) throw new Error(`Invalid email address for ${posting.companyName}`);
          await transport.sendMail({
            from: `"${(smtp.fromName || '').replace(/["\r\n]/g, '')}" <${smtp.fromEmail || smtp.user}>`,
            to,
            subject: renderTemplate('Application: {role} at {company}', { name: posting.companyName, jobTitle: posting.title }),
            text: renderTemplate('Hi, I would love to be considered for {role} at {company}.', {
              name: posting.companyName,
              jobTitle: posting.title
            })
          });
        }
      }
    });
    await postingsStore.persist();
    res.json({ batchId: randomUUID(), dryRun: isDryRun, ...result });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npm test -- src/features/email/routes.test.js`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add backend/src/features/email/routes.js backend/src/features/email/routes.test.js
git commit -m "feat: add bulk cold-email route wired to companies store and mailer transport"
```

---

## Task 15: Wire new feature routers into server.js

**Files:**
- Modify: `backend/src/server.js`

**Interfaces:**
- Produces: `/api/postings`, `/api/discovery`, `/api/email` mounted alongside the existing `/api/companies`, `/api/research`, `/api/emails` (legacy routes stay, so nothing existing breaks — spec constraint "things shouldn't break").

- [ ] **Step 1: Add the new routers**

In `backend/src/server.js`, add after the existing router requires:
```js
const postingsRouter = require('./features/postings/routes');
const discoveryRouter = require('./features/discovery/routes');
const emailBulkRouter = require('./features/email/routes');
```

And after the existing `app.use('/api/emails', emailsRouter);` line:
```js
app.use('/api/postings', postingsRouter);
app.use('/api/discovery', discoveryRouter);
app.use('/api/email', emailBulkRouter);
```

Also call `require('./features/postings/store').load()` and `require('./features/companies/store').load()` and `require('./features/discovery/cache').load()` next to the existing `load()` call near the top of the file, so the new stores are initialized on boot.

- [ ] **Step 2: Verify the server boots and the new routes respond**

Run: `cd backend && npm run dev &` then:
```bash
sleep 1
curl -s http://localhost:3001/api/health
kill %1
```
Expected: `{"ok":true,...}` — confirms nothing in the boot sequence broke.

- [ ] **Step 3: Commit**

```bash
git add backend/src/server.js
git commit -m "chore: mount postings, discovery, and bulk-email routers alongside legacy routes"
```

---

## Task 16: Frontend — shared reducer store helper

**Files:**
- Create: `frontend/src/shared/state/createFeatureStore.ts`

**Interfaces:**
- Produces: `createFeatureStore<State, Intent>(reducer, initialState) -> { getState(), dispatch(intent), subscribe(listener) }`. A `useFeatureStore` React hook built on top, consumed by Task 17's `state.ts`.

- [ ] **Step 1: Write the implementation**

There's no backend to test against here — this is a small, pure, generically-typed utility. Write it directly and verify via the TypeScript compiler rather than a runtime test (consistent with the rest of the frontend, which has no test runner configured).

```typescript
// frontend/src/shared/state/createFeatureStore.ts
import { useEffect, useState } from 'react';

export function createFeatureStore<State, Intent>(reducer: (state: State, intent: Intent) => State, initialState: State) {
  let state = initialState;
  const listeners = new Set<() => void>();

  function getState() {
    return state;
  }

  function dispatch(intent: Intent) {
    state = reducer(state, intent);
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return { getState, dispatch, subscribe };
}

export function useFeatureStore<State, Intent>(store: ReturnType<typeof createFeatureStore<State, Intent>>) {
  const [, forceRender] = useState(0);
  useEffect(() => store.subscribe(() => forceRender((n) => n + 1)), [store]);
  return [store.getState(), store.dispatch] as const;
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors referencing `createFeatureStore.ts`

- [ ] **Step 3: Commit**

```bash
git add frontend/src/shared/state/createFeatureStore.ts
git commit -m "feat: add generic Intent->reducer->State store helper for frontend features"
```

---

## Task 17: Frontend — postings API client + state

**Files:**
- Create: `frontend/src/features/postings/api.ts`
- Create: `frontend/src/features/postings/state.ts`

**Interfaces:**
- Consumes: `request`/token helpers already exported from `frontend/src/api.ts` (reused, not duplicated) and `createFeatureStore` (Task 16).
- Produces: `postingsApi: { list(params), setStatus(id, status), runDiscovery(), bulkSend(postingIds, dryRun) }`; `PostingsState`, `PostingsIntent`, `postingsReducer`. Consumed by Task 18's `Dashboard.tsx`.

- [ ] **Step 1: Write the implementation**

```typescript
// frontend/src/features/postings/api.ts
export interface Posting {
  id: string;
  companyId: string;
  companyName: string;
  domain: string;
  title: string;
  tags: string[];
  stack: string[];
  type: string;
  source: string;
  listingUrl: string;
  applyUrl: string;
  location: string;
  remote: boolean;
  postedAt: string;
  status: 'new' | 'applied' | 'emailed' | 'replied' | 'rejected';
  lastEmailAt: string | null;
}

const BASE = '/api';

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('internship_radar_token') || '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function json<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(options.headers as Record<string, string>) }
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || res.statusText);
  }
  return res.json();
}

export const postingsApi = {
  list: (params: { status?: string; source?: string; q?: string } = {}) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return json<{ postings: Posting[] }>(`/postings?${qs}`);
  },
  setStatus: (id: string, status: Posting['status']) => json<{ posting: Posting }>(`/postings/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  runDiscovery: () => json<{ total: number; perAdapter: Record<string, { count: number; error: string | null; cached: boolean }> }>('/discovery/run', { method: 'POST' }),
  bulkSend: (postingIds: string[], dryRun: boolean) =>
    json<{ attempted: number; skippedNoEmail: number; capped: number; sent: number }>('/email/bulk-send', {
      method: 'POST',
      body: JSON.stringify({ postingIds, dryRun })
    })
};
```

```typescript
// frontend/src/features/postings/state.ts
import type { Posting } from './api';

export interface PostingsState {
  postings: Posting[];
  loading: boolean;
  error: string | null;
  filters: { status: string; source: string; q: string };
  selected: Set<string>;
}

export type PostingsIntent =
  | { type: 'LOAD_START' }
  | { type: 'LOAD_SUCCESS'; postings: Posting[] }
  | { type: 'LOAD_FAILURE'; error: string }
  | { type: 'SET_FILTER'; key: keyof PostingsState['filters']; value: string }
  | { type: 'TOGGLE_SELECTED'; id: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'POSTING_UPDATED'; posting: Posting };

export const initialPostingsState: PostingsState = {
  postings: [],
  loading: false,
  error: null,
  filters: { status: '', source: '', q: '' },
  selected: new Set()
};

export function postingsReducer(state: PostingsState, intent: PostingsIntent): PostingsState {
  switch (intent.type) {
    case 'LOAD_START':
      return { ...state, loading: true, error: null };
    case 'LOAD_SUCCESS':
      return { ...state, loading: false, postings: intent.postings };
    case 'LOAD_FAILURE':
      return { ...state, loading: false, error: intent.error };
    case 'SET_FILTER':
      return { ...state, filters: { ...state.filters, [intent.key]: intent.value } };
    case 'TOGGLE_SELECTED': {
      const next = new Set(state.selected);
      if (next.has(intent.id)) next.delete(intent.id);
      else next.add(intent.id);
      return { ...state, selected: next };
    }
    case 'CLEAR_SELECTION':
      return { ...state, selected: new Set() };
    case 'POSTING_UPDATED':
      return { ...state, postings: state.postings.map((p) => (p.id === intent.posting.id ? intent.posting : p)) };
    default:
      return state;
  }
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors referencing `features/postings/api.ts` or `state.ts`

- [ ] **Step 3: Commit**

```bash
git add frontend/src/features/postings/api.ts frontend/src/features/postings/state.ts
git commit -m "feat: add postings API client and Intent/reducer state for the dashboard"
```

---

## Task 18: Frontend — Postings Dashboard page + routing

**Files:**
- Create: `frontend/src/features/postings/Dashboard.tsx`
- Modify: `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `postingsApi`, `postingsReducer`, `initialPostingsState` (Task 17), `createFeatureStore`/`useFeatureStore` (Task 16).
- Produces: the `/dashboard` route rendering Screen 1 from `docs/wireframes-phase1.html` — filterable posting list, per-row Applied toggle, multi-select, "Cold email selected" bulk action.

- [ ] **Step 1: Write the Dashboard component**

```tsx
// frontend/src/features/postings/Dashboard.tsx
import { useEffect, useMemo, useReducer } from 'react';
import { postingsApi } from './api';
import { postingsReducer, initialPostingsState } from './state';

export default function Dashboard() {
  const [state, dispatch] = useReducer(postingsReducer, initialPostingsState);

  useEffect(() => {
    dispatch({ type: 'LOAD_START' });
    postingsApi
      .list()
      .then((res) => dispatch({ type: 'LOAD_SUCCESS', postings: res.postings }))
      .catch((e: Error) => dispatch({ type: 'LOAD_FAILURE', error: e.message }));
  }, []);

  const filtered = useMemo(() => {
    return state.postings.filter((p) => {
      if (state.filters.status && p.status !== state.filters.status) return false;
      if (state.filters.source && p.source !== state.filters.source) return false;
      if (state.filters.q) {
        const q = state.filters.q.toLowerCase();
        if (!p.title.toLowerCase().includes(q) && !p.companyName.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [state.postings, state.filters]);

  async function toggleApplied(posting: (typeof state.postings)[number]) {
    const next = posting.status === 'applied' ? 'new' : 'applied';
    const res = await postingsApi.setStatus(posting.id, next);
    dispatch({ type: 'POSTING_UPDATED', posting: res.posting });
  }

  async function coldEmailSelected(dryRun: boolean) {
    const ids = [...state.selected];
    if (ids.length === 0) return;
    const result = await postingsApi.bulkSend(ids, dryRun);
    dispatch({ type: 'LOAD_START' });
    const res = await postingsApi.list();
    dispatch({ type: 'LOAD_SUCCESS', postings: res.postings });
    dispatch({ type: 'CLEAR_SELECTION' });
    alert(`Sent ${result.sent}, capped ${result.capped}, skipped (no email) ${result.skippedNoEmail}`);
  }

  return (
    <div className="postings-dashboard">
      <div className="filterbar">
        <input placeholder="Search title / company" value={state.filters.q} onChange={(e) => dispatch({ type: 'SET_FILTER', key: 'q', value: e.target.value })} />
        <select value={state.filters.status} onChange={(e) => dispatch({ type: 'SET_FILTER', key: 'status', value: e.target.value })}>
          <option value="">Status: any</option>
          <option value="new">new</option>
          <option value="applied">applied</option>
          <option value="emailed">emailed</option>
        </select>
        <button onClick={() => postingsApi.runDiscovery()}>Run discovery now</button>
      </div>

      <div className="row">
        <span>{state.selected.size} selected</span>
        <button disabled={state.selected.size === 0} onClick={() => coldEmailSelected(false)}>
          Cold email selected ({state.selected.size})
        </button>
      </div>

      {state.error && <div className="error">{state.error}</div>}

      <table>
        <thead>
          <tr>
            <th></th>
            <th>Posting</th>
            <th>Source</th>
            <th>Applied</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((p) => (
            <tr key={p.id}>
              <td>
                <input type="checkbox" checked={state.selected.has(p.id)} onChange={() => dispatch({ type: 'TOGGLE_SELECTED', id: p.id })} />
              </td>
              <td>
                <strong>{p.title}</strong>
                <div>{p.companyName}</div>
              </td>
              <td>{p.source}</td>
              <td>
                <button onClick={() => toggleApplied(p)}>{p.status === 'applied' ? 'applied ✓' : 'mark applied'}</button>
              </td>
              <td>{p.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Wire the route into App.tsx**

In `frontend/src/App.tsx`, add the import:
```tsx
import PostingsDashboard from './features/postings/Dashboard';
```
Add to `NAV`:
```tsx
{ to: '/dashboard', label: 'Postings', icon: 'P' },
```
Add to `Routes`:
```tsx
<Route path="/dashboard" element={<PostingsDashboard />} />
```

- [ ] **Step 3: Verify it type-checks and the app boots**

Run: `cd frontend && npx tsc --noEmit && npm run dev &`
Then open `http://localhost:5173/#/dashboard` in a browser (or via the `claude-in-chrome`/`run` tooling) with the backend running and a valid access token, and confirm:
- the postings list loads (empty is fine before any discovery run)
- "Run discovery now" triggers `POST /api/discovery/run` without a console error
- after discovery, postings appear, filters narrow them, "mark applied" flips status, and selecting rows enables "Cold email selected"

- [ ] **Step 4: Commit**

```bash
git add frontend/src/features/postings/Dashboard.tsx frontend/src/App.tsx
git commit -m "feat: add unified postings dashboard page with filters, applied toggle, and bulk cold email"
```

---

## Self-Review Notes

- **Spec coverage:** posting-level pipeline (Tasks 4, 12), company domain-keyed resolution (Tasks 5–6), feed + Firecrawl adapter patterns (Task 9), legacy scraper migration pattern (Task 10), per-adapter isolation + TTL cache (Tasks 8, 11), daily cap enforcement + no-email skip (Task 13), feature-based module boundaries (all backend tasks), MVI-style frontend state (Tasks 16–18) are all covered. Resume matching and AI personalization are explicitly out of scope per the spec's "Deferred" section — no task implements them.
- **Not covered by this plan, by design:** the remaining ~24 sources from `docs/remote-job-sources.md` (feed and Firecrawl adapters beyond the two built here) and the six not-yet-migrated legacy scrapers (ATS boards, Internshala, Himalayas, RemoteOK, Jobicy, Arbeitnow). Tasks 9–10 establish both adapter patterns concretely and with tests; rolling them out to the rest of the source list is mechanical repetition of those same two patterns and is scoped as a **follow-up plan** once this one is merged and verified working end-to-end, per the writing-plans "Scope Check" guidance (split a large spec into sub-project plans rather than one unbounded plan).
- **Type consistency:** `Posting.status` values (`new/applied/emailed/replied/rejected`) match across `postings/store.js` (Task 4), `email/sendBulk.js` (Task 13), and `frontend/features/postings/api.ts` (Task 17). Adapter contract (`{id, fetchPostings}`) is identical across Tasks 9, 10, and consumed uniformly in Task 11.
