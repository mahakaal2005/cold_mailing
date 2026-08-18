const { deriveDomainFromUrl } = require('./util');

function extractEmails(text) {
  return [...new Set((text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])].slice(0, 5);
}

async function searchTavily(query, { apiKey, maxResults = 30 } = {}) {
  if (!apiKey) return [];
  const results = [];
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: 'advanced',
        max_results: 20,
        include_answer: false
      }),
      signal: AbortSignal.timeout(30000)
    });
    if (!res.ok) {
      console.error('[tavily] http error', res.status);
      return [];
    }
    const data = await res.json();
    for (const r of (data.results || []).slice(0, maxResults)) {
      const title = r.title || '';
      const content = r.content || '';
      const lower = (title + ' ' + content).toLowerCase();
      if (!lower.includes('android')) continue;
      const companyMatch =
        title.match(/at\s+([A-Z][A-Za-z0-9&.\- ]{2,60}?)(\s*[-–(]|$|\s+is)/i) ||
        content.match(/company[: ]+([A-Z][A-Za-z0-9&.\- ]{2,60})/i);
      const emails = extractEmails(content);
      results.push({
        name: companyMatch ? companyMatch[1].trim().replace(/[,.;:]+$/, '') : 'Unknown',
        title,
        jobUrl: r.url,
        location: '',
        remote: /remote/i.test(lower),
        postedAt: undefined,
        description: content.slice(0, 600),
        source: 'tavily',
        domain: deriveDomainFromUrl(r.url),
        suggestedEmails: emails
      });
    }
  } catch (e) {
    console.error('[tavily] error', e.message);
  }
  return results;
}

module.exports = { searchTavily };
