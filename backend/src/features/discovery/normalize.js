const { JOB_BOARD_DOMAINS } = require('../../research/util');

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
  let domain = (raw.domain || deriveDomainFromUrl(raw.applyUrl || raw.listingUrl || raw.website || '')).toLowerCase();
  // A derived domain that's actually the job board's own host (e.g. a WWR listing
  // URL) is not the employer's domain — treat it as unresolved rather than
  // attributing every posting from that source to the job board itself.
  if (JOB_BOARD_DOMAINS.has(domain)) domain = '';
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
