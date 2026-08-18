const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const dns = require('dns').promises;
const { getDb } = require('../store');
const { renderTemplate, buildTransport, sendBatch, sanitizeEmail } = require('../mailer');

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

router.get('/status', (req, res) => {
  const log = getDb().emailLog.slice().reverse().slice(0, 50);
  res.json({ log });
});

router.get('/status/:batchId', (req, res) => {
  const entry = getDb().emailLog.find((e) => e.id === req.params.batchId);
  if (!entry) return res.status(404).json({ error: 'Batch not found' });
  res.json({ batch: entry });
});

router.post('/render', async (req, res) => {
  const { company, subject, body, useAi } = req.body || {};
  try {
    if (useAi) {
      const { extractResumeText, generateEmail } = require('../ai');
      const resumeText = await extractResumeText();
      const step = { subject, body, id: 'preview' };
      const out = await generateEmail({ company, step, resumeText, stepNumber: 1, totalSteps: 2 });
      if (out) {
        return res.json({ subject: out.subject, body: out.body, ai: true });
      }
    }
  } catch (e) {
    console.error('[render] AI path failed', e.message);
  }
  res.json({
    subject: renderTemplate(String(subject || ''), company),
    body: renderTemplate(String(body || ''), company),
    ai: false
  });
});

router.post(
  '/test',
  rateLimit({ windowMs: 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    const { to, subject, body } = req.body || {};
    const db = getDb();
    const smtp = db.settings.smtp;
    const recipient = sanitizeEmail(to);
    if (!recipient) return res.status(400).json({ error: 'A valid recipient email is required' });
    if (!smtp.host || !smtp.user || !smtp.pass) {
      return res.status(400).json({ error: 'SMTP not configured' });
    }
    const from = sanitizeEmail(smtp.fromEmail || smtp.user);
    if (!from) return res.status(400).json({ error: 'Sender email not configured' });
    try {
      const transport = buildTransport(smtp);
      const attachments = [];
      if (db.resume && require('fs').existsSync(db.resume.path)) {
        attachments.push({ filename: db.resume.filename, path: db.resume.path });
      }
      const info = await transport.sendMail({
        from: `"${String(smtp.fromName || '').replace(/["\r\n]/g, '')}" <${from}>`,
        to: recipient,
        subject: renderTemplate(subject, {}),
        text: renderTemplate(body, {}),
        attachments
      });
      res.json({ ok: true, messageId: info.messageId });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  }
);

router.post(
  '/send',
  rateLimit({ windowMs: 60 * 1000, max: 6, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    try {
      const { companyIds, stepIndex, attachResume, dryRun, delayMs } = req.body || {};
      if (!Array.isArray(companyIds) || companyIds.length === 0) {
        return res.status(400).json({ error: 'Select at least one company' });
      }
      const db = getDb();
      const sendingCfg = db.settings.sending;
      const batch = await sendBatch({
        companyIds,
        stepIndex,
        attachResume: attachResume !== undefined ? attachResume : true,
        dryRun: dryRun !== undefined ? dryRun : sendingCfg.dryRun,
        delayMs: Number(delayMs) || sendingCfg.delayMs
      });
      res.status(202).json(batch);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  }
);

// Free deliverability pre-check: MX records via Google DNS-over-HTTPS.
async function checkMxDns(domain) {
  try {
    const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`, {
      signal: AbortSignal.timeout(8000)
    });
    const data = await res.json();
    return Array.isArray(data.Answer) && data.Answer.length > 0;
  } catch {
    return false;
  }
}

router.post(
  '/verify',
  rateLimit({ windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    const emails = Array.isArray(req.body) ? req.body : req.body.emails;
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ error: 'No emails to verify' });
    }
    const db = getDb();
    const kickboxKey = db.settings.search.kickboxKey;
    const results = [];
    const unique = [...new Set(emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))].slice(0, 50);

    for (const email of unique) {
      const domain = email.split('@')[1] || '';
      let mx = await checkMxDns(domain);
      let kickbox = null;
      if (kickboxKey) {
        try {
          const r = await fetch(`https://api.kickbox.com/v2/verify?email=${encodeURIComponent(email)}&apikey=${encodeURIComponent(kickboxKey)}`, {
            signal: AbortSignal.timeout(15000)
          });
          const data = await r.json();
          kickbox = data.result; // deliverable / undeliverable / risky / unknown
          if (data.result === 'undeliverable') mx = false;
        } catch (e) {
          console.error('[kickbox] error', e.message);
        }
      }
      results.push({ email, mx, kickbox, ok: kickbox ? kickbox === 'deliverable' : mx });
      await new Promise((r) => setTimeout(r, 200));
    }
    res.json({ results });
  }
);

module.exports = router;
