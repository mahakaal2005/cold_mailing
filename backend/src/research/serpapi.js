const { deriveDomainFromUrl } = require('./util');

async function searchSerpApi(query, { apiKey, maxResults = 30 } = {}) {
  if (!apiKey) return [];
  const results = [];
  try {
    const url =
      `https://serpapi.com/search.json?engine=google_jobs&q=${encodeURIComponent(query)}` +
      `&api_key=${encodeURIComponent(apiKey)}&hl=en&gl=us`;
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) {
      console.error('[serpapi] http error', res.status);
      return [];
    }
    const data = await res.json();
    const jobs = data.jobs_results || [];
    for (const j of jobs.slice(0, maxResults)) {
      const title = j.title || '';
      const companyName =
        j.company_name ||
        (j.highlights && j.highlights[0] && j.highlights[0].includes('at ')) ||
        '';
      const postedAt = j.detected_extensions?.posted_at
        ? new Date().toISOString()
        : undefined;
      results.push({
        name: companyName || 'Unknown',
        title,
        jobUrl: j.related_links?.[0]?.link || j.share_link || '',
        location: j.location || '',
        remote: /remote/i.test((j.location || '') + (j.detected_extensions?.schedule_type || '')),
        postedAt,
        description:
          (j.detected_extensions ? Object.values(j.detected_extensions).join(' | ') : '') +
          (j.description ? ' | ' + j.description.slice(0, 500) : ''),
        source: 'serpapi',
        domain: deriveDomainFromUrl(j.related_links?.[0]?.link || '')
      });
    }
  } catch (e) {
    console.error('[serpapi] error', e.message);
  }
  return results;
}

module.exports = { searchSerpApi };
