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
