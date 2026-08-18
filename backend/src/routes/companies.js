const router = require('express').Router();
const { randomUUID } = require('crypto');
const { getDb, save } = require('../store');

const STATUSES = ['new', 'queued', 'sent', 'opened', 'replied', 'rejected', 'skipped'];

function coerceRemote(v) {
  if (typeof v === 'boolean') return v;
  return /^(yes|true|1|y|remote|on)$/i.test(String(v).trim());
}

function coerceStatus(v, fallback) {
  const s = String(v || '');
  return STATUSES.includes(s) ? s : fallback;
}

function cleanBody(body, partial = false) {
  const allowed = [
    'name',
    'domain',
    'website',
    'careersUrl',
    'email',
    'contactName',
    'location',
    'remote',
    'source',
    'jobTitle',
    'jobUrl',
    'jobDescription',
    'status',
    'notes',
    'suggestedEmails',
    'guessedEmails',
    'verifiedEmails',
    'postedAt',
    'emailStep',
    'lastEmailAt'
  ];
  const out = {};
  for (const key of allowed) {
    if (body[key] !== undefined) {
      if (key === 'remote') out.remote = coerceRemote(body[key]);
      else if (key === 'status') out.status = coerceStatus(body[key], body[key]);
      else if (key === 'emailStep') out.emailStep = Math.max(0, Number(body[key]) || 0);
      else out[key] = body[key];
    }
  }
  if (!partial) {
    out.status = coerceStatus(out.status, 'new');
    if (out.source === undefined) out.source = 'manual';
    if (out.remote === undefined) out.remote = false;
  }
  return out;
}

function pushHistory(company, from, to) {
  if (!from || from === to) return;
  if (!Array.isArray(company.history)) company.history = [];
  company.history.push({ at: new Date().toISOString(), from, to });
  if (company.history.length > 200) company.history = company.history.slice(-200);
}

router.get('/', (req, res) => {
  const { status, remote, source, q } = req.query;
  let list = getDb().companies.slice();
  if (status) list = list.filter((c) => c.status === status);
  if (remote !== undefined && remote !== '') {
    const want = remote === 'true';
    list = list.filter((c) => !!c.remote === want);
  }
  if (source) list = list.filter((c) => c.source === source);
  if (q) {
    const s = q.toLowerCase();
    list = list.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(s) ||
        (c.jobTitle || '').toLowerCase().includes(s) ||
        (c.location || '').toLowerCase().includes(s) ||
        (c.email || '').toLowerCase().includes(s)
    );
  }
  list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  res.json({ companies: list });
});

router.get('/stats', (req, res) => {
  const companies = getDb().companies;
  const by = {};
  const bySource = {};
  for (const c of companies) {
    by[c.status || 'new'] = (by[c.status || 'new'] || 0) + 1;
    const src = c.source || 'manual';
    bySource[src] = bySource[src] || { total: 0, replied: 0, sent: 0 };
    bySource[src].total += 1;
    if (c.status === 'replied') bySource[src].replied += 1;
    if (c.status === 'sent' || c.status === 'opened' || c.status === 'replied') bySource[src].sent += 1;
  }
  const sent = (by.sent || 0) + (by.opened || 0) + (by.replied || 0);
  res.json({
    total: companies.length,
    remote: companies.filter((c) => c.remote).length,
    byStatus: by,
    bySource,
    sent,
    replied: by.replied || 0
  });
});

router.get('/:id', (req, res) => {
  const c = getDb().companies.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  res.json({ company: c });
});

router.post('/', async (req, res) => {
  const body = cleanBody(req.body);
  if (!body.name) return res.status(400).json({ error: 'Company name is required' });
  const nameKey = body.name.toLowerCase().trim();
  if (getDb().companies.some((c) => c.name.toLowerCase().trim() === nameKey)) {
    return res.status(409).json({ error: `Company "${body.name}" already exists in the pipeline` });
  }
  const company = {
    id: randomUUID(),
    ...body,
    emailStep: body.emailStep || 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  getDb().companies.push(company);
  await save();
  res.status(201).json({ company });
});

router.post('/import', async (req, res) => {
  const rows = Array.isArray(req.body) ? req.body : req.body.companies;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'No companies to import' });
  }
  const now = new Date().toISOString();
  const created = [];
  const seen = new Set(getDb().companies.map((c) => c.name.toLowerCase().trim()));
  for (const row of rows) {
    const body = cleanBody(row);
    if (!body.name) continue;
    const key = body.name.toLowerCase().trim();
    if (seen.has(key)) continue;
    seen.add(key);
    const company = {
      id: randomUUID(),
      ...body,
      status: coerceStatus(body.status, 'new'),
      source: body.source || 'excel',
      remote: coerceRemote(body.remote),
      emailStep: body.emailStep || 0,
      createdAt: now,
      updatedAt: now
    };
    getDb().companies.push(company);
    created.push(company);
  }
  await save();
  res.status(201).json({ imported: created.length, skipped: rows.length - created.length, companies: created });
});

router.put('/:id', async (req, res) => {
  const c = getDb().companies.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Not found' });
  const patch = cleanBody(req.body, true);
  if (patch.status !== undefined && patch.status !== c.status) {
    pushHistory(c, c.status, patch.status);
  }
  Object.assign(c, patch, { updatedAt: new Date().toISOString() });
  await save();
  res.json({ company: c });
});

router.delete('/:id', async (req, res) => {
  const idx = getDb().companies.findIndex((x) => x.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  const [removed] = getDb().companies.splice(idx, 1);
  await save();
  res.json({ ok: true, removed: removed.name });
});

module.exports = router;
