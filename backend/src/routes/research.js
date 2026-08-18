const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { discover, sourcesStatus } = require('../research');
const { toCompany, resolveEmails } = require('../research/util');
const { enrichWithAts } = require('../research/ats');
const { getDb } = require('../store');

const discoverLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Discovery is rate limited - wait a minute between runs.' }
});

router.get('/sources', (req, res) => {
  res.json({ sources: sourcesStatus() });
});

router.post('/discover', discoverLimiter, async (req, res) => {
  try {
    const { query, sources, remoteOnly, maxResults, resolveEmail, enrichAts } = req.body || {};
    const result = await discover({
      query,
      sources,
      remoteOnly: remoteOnly !== undefined ? remoteOnly : getDb().settings.search.remoteOnly,
      maxResults: Number(maxResults) || 30,
      resolveEmail: resolveEmail !== undefined ? resolveEmail : true,
      enrichAts: enrichAts !== undefined ? enrichAts : true
    });
    res.json(result);
  } catch (e) {
    console.error('[research/discover] failed', e);
    res.status(500).json({ error: e.message });
  }
});

router.post('/resolve-emails', rateLimit({ windowMs: 60 * 1000, max: 20 }), async (req, res) => {
  const company = toCompany(req.body || {});
  const { verified, guessed } = await resolveEmails(company);
  res.json({ verified, guessed });
});

router.post('/ats', rateLimit({ windowMs: 60 * 1000, max: 30 }), async (req, res) => {
  const company = toCompany(req.body || {});
  const result = await enrichWithAts(company);
  res.json(result);
});

module.exports = router;
