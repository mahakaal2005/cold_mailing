const { isAndroidish, isInternish } = require('./util');

async function searchArbeitnow(query, { maxResults = 40 } = {}) {
  const out = [];
  try {
    for (let page = 1; page <= 2; page++) {
      const url = `https://www.arbeitnow.com/api/job-board-api?search=${encodeURIComponent(query || 'android')}&page=${page}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) break;
      const data = await res.json();
      const list = data.data || [];
      for (const j of list) {
        const title = j.title || '';
        const tags = (j.tags || []).join(' ').toLowerCase();
        const tagHit = tags.includes('android') || tags.includes('mobile development');
        if (!isAndroidish(title) && !tagHit) continue;
        const remote = !!j.remote;
        const postedAt = j.created_at ? new Date(j.created_at * 1000 || j.created_at).toISOString() : undefined;
        out.push({
          name: j.company_name,
          title,
          jobUrl: j.url,
          location: (j.locations || []).join(', ') || 'Unknown',
          remote,
          postedAt,
          description: [j.tags ? j.tags.join(', ') : '', j.salary ? j.salary : ''].filter(Boolean).join(' | '),
          source: 'arbeitnow',
          domain: ''
        });
      }
      if (list.length < 20) break;
    }
    const scored = out
      .map((j) => ({ ...j, score: (isInternish(j.title) ? 3 : 0) + (j.remote ? 1 : 0) }))
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, maxResults).map(({ score, ...j }) => j);
  } catch (e) {
    console.error('[arbeitnow] error', e.message);
    return [];
  }
}

module.exports = { searchArbeitnow };
