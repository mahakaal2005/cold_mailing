const router = require('express').Router();
const { getDb, save } = require('../store');

function mask(value) {
  return value ? '********' : '';
}

router.get('/', (req, res) => {
  const db = getDb();
  res.json({
    settings: {
      smtp: {
        host: db.settings.smtp.host,
        port: db.settings.smtp.port,
        secure: db.settings.smtp.secure,
        user: db.settings.smtp.user,
        pass: mask(db.settings.smtp.pass),
        fromName: db.settings.smtp.fromName,
        fromEmail: db.settings.smtp.fromEmail
      },
      search: {
        serpApiKey: mask(db.settings.search.serpApiKey),
        tavilyKey: mask(db.settings.search.tavilyKey),
        hunterKey: mask(db.settings.search.hunterKey),
        kickboxKey: mask(db.settings.search.kickboxKey),
        remoteOnly: db.settings.search.remoteOnly,
        maxResults: db.settings.search.maxResults
      },
      sending: {
        delayMs: db.settings.sending.delayMs,
        dryRun: db.settings.sending.dryRun,
        dailyCap: db.settings.sending.dailyCap
      },
      ai: {
        enabled: !!db.settings.ai.enabled,
        provider: db.settings.ai.provider || 'groq',
        model: db.settings.ai.model || '',
        baseUrl: db.settings.ai.baseUrl || '',
        apiKey: mask(db.settings.ai.apiKey)
      },
      hasSmtpPass: !!db.settings.smtp.pass,
      hasSerpApiKey: !!db.settings.search.serpApiKey,
      hasTavilyKey: !!db.settings.search.tavilyKey,
      hasHunterKey: !!db.settings.search.hunterKey,
      hasKickboxKey: !!db.settings.search.kickboxKey,
      hasAiKey: !!db.settings.ai.apiKey
    },
    sequences: db.sequences,
    resume: db.resume
  });
});

function applySecret(current, incoming) {
  if (incoming === undefined) return current;
  if (incoming === '********' || incoming === '') return current;
  return String(incoming).trim();
}

router.put('/', async (req, res) => {
  const db = getDb();
  const { smtp, search, sending, ai } = req.body;

  if (smtp) {
    const next = { ...db.settings.smtp };
    if (smtp.host !== undefined) next.host = smtp.host;
    if (smtp.port !== undefined) next.port = Number(smtp.port) || 587;
    if (smtp.secure !== undefined) next.secure = !!smtp.secure;
    if (smtp.user !== undefined) next.user = smtp.user;
    if (smtp.pass !== undefined) next.pass = applySecret(db.settings.smtp.pass, smtp.pass);
    if (smtp.fromName !== undefined) next.fromName = smtp.fromName;
    if (smtp.fromEmail !== undefined) next.fromEmail = smtp.fromEmail;
    db.settings.smtp = next;
  }
  if (search) {
    const next = { ...db.settings.search };
    for (const key of ['serpApiKey', 'tavilyKey', 'hunterKey', 'kickboxKey']) {
      if (search[key] !== undefined) next[key] = applySecret(db.settings.search[key], search[key]);
    }
    if (search.remoteOnly !== undefined) next.remoteOnly = !!search.remoteOnly;
    if (search.maxResults !== undefined) next.maxResults = Math.min(Math.max(Number(search.maxResults) || 30, 1), 100);
    db.settings.search = next;
  }
  if (sending) {
    const next = { ...db.settings.sending };
    if (sending.delayMs !== undefined) next.delayMs = Number(sending.delayMs) || 15000;
    if (sending.dryRun !== undefined) next.dryRun = !!sending.dryRun;
    if (sending.dailyCap !== undefined) next.dailyCap = Math.max(1, Number(sending.dailyCap) || 40);
    db.settings.sending = next;
  }
  if (ai) {
    const next = { ...(db.settings.ai || {}) };
    if (ai.enabled !== undefined) next.enabled = !!ai.enabled;
    if (ai.provider !== undefined) next.provider = ['groq', 'google', 'anthropic', 'openai'].includes(ai.provider) ? ai.provider : 'groq';
    if (ai.model !== undefined) next.model = String(ai.model || '').trim();
    if (ai.baseUrl !== undefined) next.baseUrl = String(ai.baseUrl || '').trim();
    if (ai.apiKey !== undefined) next.apiKey = applySecret(db.settings.ai.apiKey, ai.apiKey);
    db.settings.ai = next;
  }
  await save();
  res.json({ ok: true });
});

// Test the configured AI provider with a sample company. Does not touch settings.
router.post('/ai/test', async (req, res) => {
  try {
    const { testConfig } = require('../ai');
    const { extractResumeText } = require('../ai');
    const resumeText = await extractResumeText();
    const out = await testConfig({ resumeText });
    res.json({ ok: true, subject: out.subject, body: out.body });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.put('/sequences', async (req, res) => {
  const db = getDb();
  const seq = Array.isArray(req.body) ? req.body : req.body.sequences;
  if (!Array.isArray(seq) || seq.length === 0) {
    return res.status(400).json({ error: 'At least one sequence step is required' });
  }
  db.sequences = seq.map((s, i) => ({
    id: s.id || `step${i + 1}`,
    delayDays: Number(s.delayDays) || 0,
    subject: typeof s.subject === 'string' ? s.subject : '',
    body: typeof s.body === 'string' ? s.body : ''
  }));
  await save();
  res.json({ ok: true, sequences: db.sequences });
});

module.exports = router;
