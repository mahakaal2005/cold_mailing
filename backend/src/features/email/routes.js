// backend/src/features/email/routes.js
const router = require('express').Router();
const { randomUUID } = require('crypto');
const postingsStore = require('../postings/store');
const companiesStore = require('../companies/store');
const { getDb, load } = require('../../store');
const { buildTransport, sanitizeEmail, renderTemplate, sentTodayCount: legacySentTodayCount } = require('../../mailer');
// Required at module top-level (not lazily inside the handler): the route
// test mocks './sendBulk' by monkeypatching Module.prototype.require only
// around the `require('./routes')` call, then restoring it immediately
// afterward. A require inside the handler body would run later, at request
// time, after the patch is already restored, and would silently load the
// real sendBulk module instead of the mock.
const { bulkSend } = require('./sendBulk');

// Shares the daily cap budget with the legacy /api/emails/send flow
// (backend/src/mailer.js's own sentTodayCount, over db.emailLog) — otherwise
// the two independently-mounted send paths each get their own full cap and
// combined sends can exceed the configured daily limit.
function sentTodayCount() {
  const today = new Date().toISOString().slice(0, 10);
  let n = legacySentTodayCount();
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
    postingsStore.load();
    companiesStore.load();
    const db = getDb() || load();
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
