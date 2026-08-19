const { isAndroidish, isInternish } = require('../../../../research/util');

async function searchRemotive(query, { maxResults = 40 } = {}) {
  const terms = ['android developer', 'android intern', 'android', 'mobile developer', 'kotlin'];
  const jobs = [];
  const seen = new Set();

  for (const term of terms) {
    for (let page = 0; page < 2; page++) {
      try {
        const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(term)}&limit=100&page=${page}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) continue;
        const data = await res.json();
        const list = data.jobs || [];
        for (const j of list) {
          const title = j.title || '';
          const lower = title.toLowerCase();
          if (!isAndroidish(title) && !lower.includes('mobile')) continue;
          if (seen.has(title + '|' + j.company_name)) continue;
          seen.add(title + '|' + j.company_name);
          jobs.push({
            name: j.company_name,
            title,
            jobUrl: j.url,
            location: j.candidate_required_location || 'Remote',
            remote: true,
            postedAt: j.publication_date ? new Date(j.publication_date).toISOString() : undefined,
            description: [j.job_type, j.salary].filter(Boolean).join(' | '),
            source: 'remotive',
            domain: ''
          });
        }
        if (list.length < 100) break;
      } catch (e) {
        console.error('[remotive] error', e.message);
        break;
      }
    }
  }

  const scored = jobs
    .map((j) => ({ ...j, score: (isInternish(j.title) ? 3 : 0) + (j.title.toLowerCase().includes('android') ? 1 : 0) }))
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults).map(({ score, ...j }) => j);
}

module.exports = { searchRemotive };
