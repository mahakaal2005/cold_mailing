const express = require('express');
const { load, getDb } = require('./store');
const { ensureToken, verifyToken, requireAuth } = require('./auth');
const companiesRouter = require('./routes/companies');
const researchRouter = require('./routes/research');
const settingsRouter = require('./routes/settings');
const resumeRouter = require('./routes/resume');
const emailsRouter = require('./routes/emails');
const postingsRouter = require('./features/postings/routes');
const discoveryRouter = require('./features/discovery/routes');
const emailBulkRouter = require('./features/email/routes');

load();
require('./features/postings/store').load();
require('./features/companies/store').load();
require('./features/discovery/cache').load();

// Recover from a previously interrupted batch on boot.
(function recover() {
  const db = getDb();
  let dirty = false;
  for (const entry of db.emailLog || []) {
    if (entry.status === 'running') {
      entry.status = 'error';
      entry.finishedAt = new Date().toISOString();
      entry.error = 'Interrupted by server restart';
      dirty = true;
    }
  }
  for (const c of db.companies || []) {
    if (c.status === 'queued') {
      c.status = 'new';
      dirty = true;
    }
  }
  if (dirty) require('./store').save();
})();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

const rateLimit = require('express-rate-limit');
const strictLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, slow down.' }
});

app.get('/api/health', (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

app.post('/api/auth/login', strictLimiter, (req, res) => {
  const t = req.body && req.body.token;
  if (verifyToken(t)) return res.json({ ok: true });
  res.status(401).json({ error: 'Invalid access token' });
});

app.get('/api/auth/status', (req, res) => res.json({ configured: true }));

// Everything below requires the access token.
app.use('/api', requireAuth);

app.use('/api/companies', companiesRouter);
app.use('/api/research', researchRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/resume', resumeRouter);
app.use('/api/emails', emailsRouter);
app.use('/api/postings', postingsRouter);
app.use('/api/discovery', discoveryRouter);
app.use('/api/email', emailBulkRouter);

app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || (err.type === 'entity.parse.failed' ? 400 : 500);
  const code = err.code;
  if (code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File too large (max 10 MB)' });
  if (code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ error: 'Unexpected file field' });
  console.error('[server] error', err.message);
  res.status(status).json({ error: err.message || 'Internal server error' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  const token = ensureToken();
  console.log(`[backend] listening on http://localhost:${PORT}`);
  console.log(`[backend] access token: ${token}`);
  console.log(`[backend] this token is required to use the app; it is also saved in backend/data/auth.token`);
});
