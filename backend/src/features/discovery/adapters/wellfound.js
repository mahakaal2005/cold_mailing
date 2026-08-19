const TARGET_URL = 'https://wellfound.com/jobs';

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    postings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          companyName: { type: 'string' },
          applyUrl: { type: 'string' },
          location: { type: 'string' }
        }
      }
    }
  }
};

async function firecrawlScrape(url, { apiKey, fetchImpl = fetch }) {
  const res = await fetchImpl('https://api.firecrawl.dev/v1/scrape', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ url, formats: ['extract'], extract: { schema: EXTRACT_SCHEMA } }),
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(`firecrawl scrape returned ${res.status}`);
  const data = await res.json();
  return (data && data.data && data.data.extract && data.data.extract.postings) || [];
}

async function fetchPostings({ apiKey, fetchImpl } = {}) {
  if (!apiKey) throw new Error('Firecrawl API key not configured');
  const raw = await firecrawlScrape(TARGET_URL, { apiKey, fetchImpl });
  return raw.map((p) => ({
    companyName: p.companyName || '',
    title: p.title || '',
    applyUrl: p.applyUrl || '',
    listingUrl: p.applyUrl || TARGET_URL,
    location: p.location || '',
    remote: true,
    type: /intern/i.test(p.title || '') ? 'internship' : 'full-time'
  }));
}

const id = 'wellfound';
module.exports = { id, fetchPostings, firecrawlScrape };
