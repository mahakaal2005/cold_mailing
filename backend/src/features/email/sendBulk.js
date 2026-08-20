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
  let failed = 0;
  const errors = [];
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
    // A single send failure (bad recipient, transient SMTP error) must not abort
    // the rest of the batch or lose the status of postings already sent above.
    try {
      await sendOne({ posting, company, email });
      if (!dryRun) {
        budget--;
        setStatus(postingId, 'emailed');
      }
      sent++;
    } catch (e) {
      failed++;
      errors.push({ postingId, error: e.message });
    }
  }

  return { attempted, skippedNoEmail, capped, sent, failed, errors };
}

module.exports = { bulkSend, bestEmail };
