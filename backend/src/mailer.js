const nodemailer = require('nodemailer');
const fs = require('fs');
const { randomUUID } = require('crypto');
const { getDb, save } = require('./store');
const { extractResumeText, generateEmail } = require('./ai');

const TERMINAL_STATUSES = ['replied', 'rejected', 'skipped'];
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function sanitizeEmail(raw) {
  const e = String(raw || '').trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return null;
  if (/[\r\n]/.test(raw || '')) return null;
  return e;
}

function sanitizeName(raw) {
  return String(raw || '')
    .replace(/["\r\n]/g, '')
    .slice(0, 80);
}

function renderTemplate(text, company = {}) {
  company = company || {};
  const firstName = (company.contactName || '').split(' ')[0] || '';
  const map = {
    company: company.name || '',
    company_name: company.name || '',
    first_name: firstName,
    contact_name: company.contactName || '',
    role: company.jobTitle || 'Android Developer Internship',
    location: company.location || '',
    domain: company.domain || '',
    website: company.domain || company.website || '',
    year: String(new Date().getFullYear()),
    date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  };
  return (text || '').replace(/\{([a-zA-Z_]+)\}/g, (m, k) => map[k] ?? m);
}

function buildTransport(smtp) {
  return nodemailer.createTransport({
    host: smtp.host,
    port: Number(smtp.port) || 587,
    secure: !!smtp.secure || Number(smtp.port) === 465,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 30000
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function jitter(ms) {
  const lo = Math.round(ms * 0.7);
  const hi = Math.round(ms * 1.3);
  return lo + Math.floor(Math.random() * (hi - lo));
}

let activeSend = false;

function sentTodayCount() {
  const today = new Date().toISOString().slice(0, 10);
  let n = 0;
  for (const b of getDb().emailLog || []) {
    if (b.dryRun) continue;
    for (const it of b.items || []) {
      if (it.status === 'sent' && it.sentAt && it.sentAt.slice(0, 10) === today) n++;
    }
  }
  return n;
}

async function sendBatch({ companyIds = [], stepIndex, attachResume = true, dryRun = true, delayMs = 15000 }) {
  const db = getDb();
  const smtp = db.settings.smtp;
  const sequences = db.sequences || [];
  const batchId = randomUUID();

  if (activeSend) {
    throw new Error('A send batch is already running. Wait for it to finish before starting another.');
  }

  if (!dryRun && (!smtp.host || !smtp.user || !smtp.pass)) {
    throw new Error('SMTP is not configured. Go to Settings and add your SMTP credentials.');
  }

  const resume = db.resume;
  if (attachResume && !resume && !dryRun) {
    throw new Error('No resume uploaded. Upload a resume in Settings first.');
  }
  const from = sanitizeEmail(smtp.fromEmail || smtp.user || '');
  if (!dryRun && !from) throw new Error('Sender email (fromEmail) is not configured.');

  const companies = db.companies.filter(
    (c) => companyIds.includes(c.id) && c.email && !TERMINAL_STATUSES.includes(c.status)
  );
  if (companies.length === 0) {
    throw new Error('No eligible companies selected (need an email address and a non-terminal status).');
  }
  if (companies.length < companyIds.length) {
    const missing = companyIds.length - companies.length;
    throw new Error(`${missing} of ${companyIds.length} selected companies are not eligible (no email or already replied/rejected/skipped).`);
  }

  const dayCap = Number(db.settings.sending.dailyCap) || 40;
  if (!dryRun) {
    const projected = sentTodayCount() + companies.length;
    if (projected > dayCap) {
      throw new Error(`Daily send cap exceeded: ${sentTodayCount()} sent today, ${companies.length} would push you over the ${dayCap} limit.`);
    }
  }

  const now = new Date().toISOString();
  const logEntry = {
    id: batchId,
    startedAt: now,
    finishedAt: null,
    dryRun,
    delayMs,
    total: companies.length,
    sent: 0,
    failed: 0,
    status: 'running',
    items: [],
    error: null
  };
  db.emailLog.push(logEntry);
  if (db.emailLog.length > require('./store').MAX_LOG_BATCHES) {
    db.emailLog = db.emailLog.slice(-require('./store').MAX_LOG_BATCHES);
  }

  // Reserve recipients immediately so a second submit cannot double-send.
  if (!dryRun) {
    for (const company of companies) {
      company.status = 'queued';
      company.updatedAt = now;
    }
  }
  await save();

  activeSend = true;
  let transport = null;
  if (!dryRun) transport = buildTransport(smtp);

  const processAsync = async () => {
    try {
      // Resume text is needed for AI personalization; parse once per batch.
      let resumeText = null;
      const getResumeText = async () => {
        if (resumeText === null) resumeText = await extractResumeText();
        return resumeText;
      };

      for (const company of companies) {
        const prevStatus = company.status;
        const stepIdx =
          stepIndex !== undefined
            ? Math.min(Number(stepIndex) || 0, Math.max(sequences.length - 1, 0))
            : Math.min(company.emailStep || 0, Math.max(sequences.length - 1, 0));
        const step = sequences[stepIdx] || sequences[0] || { subject: '', body: '' };
        const to = sanitizeEmail(company.email);

        // Try AI-personalized content first; fall back to the template.
        const personalized = await generateEmail({
          company,
          step,
          resumeText: await getResumeText(),
          stepNumber: stepIdx + 1,
          totalSteps: sequences.length
        });
        const subject = (personalized && personalized.subject) || renderTemplate(step.subject, company);
        const body = (personalized && personalized.body) || renderTemplate(step.body, company);

        const item = {
          companyId: company.id,
          companyName: company.name,
          to: to || company.email,
          subject,
          step: stepIdx + 1,
          status: 'pending',
          sentAt: null,
          error: null
        };
        logEntry.items.push(item);
        await save();

        if (!to) {
          item.status = 'failed';
          item.error = 'Invalid email address';
          logEntry.failed += 1;
          if (!dryRun) {
            company.status = prevStatus === 'queued' ? 'new' : prevStatus;
            company.updatedAt = new Date().toISOString();
          }
          await save();
          continue;
        }

        const mailOptions = {
          from: `"${sanitizeName(smtp.fromName || company.name)}" <${from || 'dryrun@example.com'}>`,
          to,
          subject: item.subject,
          text: body
        };
        const attachments = [];
        if (attachResume && resume && fs.existsSync(resume.path)) {
          attachments.push({ filename: resume.filename, path: resume.path });
        }
        mailOptions.attachments = attachments;

        try {
          if (dryRun) {
            item.status = 'dry-run';
            logEntry.sent += 1;
          } else {
            const info = await transport.sendMail(mailOptions);
            const accepted = (info.accepted || []).filter((a) => String(a).toLowerCase() === to);
            if (accepted.length === 0) {
              throw new Error('SMTP server did not accept the recipient');
            }
            item.status = 'sent';
            item.sentAt = new Date().toISOString();
            logEntry.sent += 1;
            company.status = 'sent';
            company.emailStep = Math.max(company.emailStep || 0, stepIdx + 1);
            company.lastEmailAt = item.sentAt;
            pushHistory(company, prevStatus, 'sent');
          }
        } catch (e) {
          item.status = 'failed';
          item.error = e.message;
          logEntry.failed += 1;
          if (!dryRun) {
            company.status = prevStatus === 'queued' ? 'new' : prevStatus;
            company.updatedAt = new Date().toISOString();
          }
        }
        await save();

        if (company !== companies[companies.length - 1]) {
          await sleep(jitter(delayMs));
        }
      }
      logEntry.finishedAt = new Date().toISOString();
      logEntry.status = 'done';
    } catch (e) {
      logEntry.status = 'error';
      logEntry.error = e.message;
      if (!dryRun) {
        for (const company of companies) {
          if (company.status === 'queued') {
            company.status = 'new';
            company.updatedAt = new Date().toISOString();
          }
        }
      }
    } finally {
      logEntry.finishedAt = logEntry.finishedAt || new Date().toISOString();
      if (logEntry.status === 'running') logEntry.status = 'error';
      activeSend = false;
      await save();
    }
  };

  processAsync();

  return { batchId, total: companies.length, dryRun };
}

function pushHistory(company, from, to) {
  if (from === to) return;
  if (!Array.isArray(company.history)) company.history = [];
  company.history.push({ at: new Date().toISOString(), from, to });
  if (company.history.length > 200) company.history = company.history.slice(-200);
}

module.exports = { renderTemplate, buildTransport, sendBatch, sanitizeEmail, sentTodayCount };
