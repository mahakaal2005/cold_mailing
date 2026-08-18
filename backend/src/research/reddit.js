const { deriveDomainFromUrl } = require('./util');

const USER_AGENT = 'InternshipRadar/1.0 (job discovery research tool)';

function extractEmails(text) {
  return [...new Set((text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])].slice(0, 5);
}

async function searchReddit(query, { maxResults = 30 } = {}) {
  const results = [];
  const q = `${query} remote`;
  const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(q)}&sort=new&limit=25&t=month&type=link`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(20000)
    });
    if (!res.ok) {
      console.error('[reddit] http error', res.status);
      return [];
    }
    const data = await res.json();
    const posts = data?.data?.children || [];
    for (const child of posts) {
      const p = child?.data;
      if (!p || p.is_self === false && !p.selftext) continue;
      const text = (p.title || '') + ' ' + (p.selftext || '');
      const lower = text.toLowerCase();
      if (!lower.includes('android')) continue;
      const urls = [...new Set((p.selftext || '').match(/https?:\/\/[^\s)"]+/g) || [])].slice(0, 3);
      const domain = deriveDomainFromUrl(urls[0] || '');
      const emails = extractEmails(p.selftext);
      const internship = /intern/i.test(lower);
      results.push({
        name: domain || p.subreddit_name_prefixed || 'Unknown',
        title: p.title,
        jobUrl: `https://www.reddit.com${p.permalink || ''}`,
        location: '',
        remote: /remote/i.test(lower),
        postedAt: p.created_utc ? new Date(p.created_utc * 1000).toISOString() : undefined,
        description: (p.selftext || '').slice(0, 600),
        source: 'reddit',
        domain,
        suggestedEmails: emails,
        intern: internship
      });
    }
  } catch (e) {
    console.error('[reddit] error', e.message);
  }
  return results.slice(0, maxResults);
}

module.exports = { searchReddit };
