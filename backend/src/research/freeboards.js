const { isAndroidish, isInternish } = require('./util');

function matchMobile(title) {
  const t = (title || '').toLowerCase();
  return isAndroidish(t) || t.includes('mobile') || t.includes('app developer');
}

async function searchHimalayas(query, { maxResults = 40 } = {}) {
  const out = [];
  try {
    for (let page = 0; page < 5; page++) {
      const url = `https://himalayas.app/jobs/api?limit=100&offset=${page * 20}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) break;
      const data = await res.json();
      const jobs = data.jobs || [];
      for (const j of jobs) {
        const title = j.title || '';
        const cats = (j.categories || []).join(' ').toLowerCase();
        if (!matchMobile(title) && !cats.includes('mobile')) continue;
        const seniority = (j.seniority || '').toLowerCase();
        const intern = /intern|entry|junior/.test(seniority) || isInternish(title);
        out.push({
          name: j.companyName,
          title,
          jobUrl: j.applicationLink || `https://himalayas.app/jobs/${j.companySlug || ''}/${j.guid || ''}`,
          location: (j.locationRestrictions || []).slice(0, 3).join(', '),
          remote: true,
          postedAt: j.pubDate ? new Date(j.pubDate).toISOString() : undefined,
          description: (j.excerpt || j.description || '').slice(0, 800),
          source: 'himalayas',
          domain: '',
          intern
        });
      }
      if (jobs.length < 20) break;
    }
  } catch (e) {
    console.error('[himalayas] error', e.message);
  }
  return out.slice(0, maxResults);
}

async function searchRemoteOk(query, { maxResults = 40 } = {}) {
  const out = [];
  try {
    const res = await fetch('https://remoteok.com/api', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    for (const j of data) {
      if (!j.position) continue;
      const title = j.position;
      if (!matchMobile(title)) continue;
      const tags = (j.tags || []).join(' ').toLowerCase();
      out.push({
        name: j.company,
        title,
        jobUrl: j.apply_url || j.url || '',
        location: j.location || '',
        remote: true,
        postedAt: j.date ? new Date(j.date).toISOString() : undefined,
        description: (j.description || '').slice(0, 600),
        source: 'remoteok',
        domain: '',
        intern: isInternish(title) || /intern/i.test(tags)
      });
    }
  } catch (e) {
    console.error('[remoteok] error', e.message);
  }
  return out.slice(0, maxResults);
}

async function searchJobicy(query, { maxResults = 40 } = {}) {
  const out = [];
  try {
    const res = await fetch('https://jobicy.com/api/v2/remote-jobs?count=100', {
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return [];
    const data = await res.json();
    for (const j of data.jobs || []) {
      const title = j.jobTitle || '';
      if (!matchMobile(title)) continue;
      const level = (j.jobLevel || '').toLowerCase();
      out.push({
        name: j.companyName,
        title,
        jobUrl: j.url || j.applyUrl || '',
        location: j.jobGeo || '',
        remote: true,
        postedAt: j.pubDate ? new Date(j.pubDate).toISOString() : undefined,
        description: (j.jobExcerpt || j.jobDescription || '').slice(0, 600),
        source: 'jobicy',
        domain: '',
        intern: /intern|entry|junior/.test(level) || isInternish(title)
      });
    }
  } catch (e) {
    console.error('[jobicy] error', e.message);
  }
  return out.slice(0, maxResults);
}

module.exports = { searchHimalayas, searchRemoteOk, searchJobicy };
