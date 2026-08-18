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
  const domain = (raw.domain || deriveDomainFromUrl(raw.applyUrl || raw.listingUrl || raw.website || '')).toLowerCase();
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
