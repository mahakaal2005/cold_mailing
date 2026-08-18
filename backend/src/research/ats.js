const { isAndroidish, isInternish } = require('./util');

const ATS_PROVIDERS = [
  {
    id: 'greenhouse',
    base: 'https://boards-api.greenhouse.io/v1/boards',
    matchJob: (j) => isAndroidish(j.title) || /mobile/i.test(j.title || ''),
    parse: (j, slug) => ({
      jobTitle: j.title,
      jobUrl: j.absolute_url || `https://boards.greenhouse.io/${slug}/jobs/${j.id}`,
      careersUrl: `https://boards.greenhouse.io/${slug}`,
      jobDescription: (j.content || '').replace(/<[^>]+>/g, ' ').slice(0, 900),
      postedAt: j.updated_at ? new Date(j.updated_at).toISOString() : undefined,
      intern: isInternish(j.title)
    })
  },
  {
    id: 'lever',
    base: 'https://api.lever.co/v0/postings',
    matchJob: (j) => isAndroidish(j.text || j.headline || '') || /mobile/i.test((j.text || '') + (j.headline || '')),
    parse: (j) => ({
      jobTitle: j.headline || j.text,
      jobUrl: j.hostedUrl || '',
      careersUrl: j.hostedUrl ? new URL(j.hostedUrl).origin + '/jobs' : '',
      jobDescription: (j.text || '').slice(0, 900),
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : undefined,
      intern: isInternish(j.headline || j.text || '')
    })
  },
  {
    id: 'ashby',
    base: 'https://api.ashbyhq.com/posting-api/job-board',
    matchJob: (j) => isAndroidish(j.title) || /mobile/i.test(j.title || ''),
    parse: (j) => ({
      jobTitle: j.title,
      jobUrl: j.jobUrl || '',
      careersUrl: j.jobUrl ? new URL(j.jobUrl).origin + '/jobs' : '',
      jobDescription: (j.descriptionHtml || j.descriptionPlain || '').replace(/<[^>]+>/g, ' ').slice(0, 900),
      postedAt: j.publishedAt ? new Date(j.publishedAt).toISOString() : undefined,
      intern: isInternish(j.title)
    })
  }
];

function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function candidateSlugs(company) {
  const slugs = new Set();
  const domain = (company.domain || '').toLowerCase().replace(/^www\./, '');
  if (domain) {
    const base = domain.split('.')[0];
    if (base) slugs.add(base);
    slugs.add(domain);
  }
  if (company.name) {
    slugs.add(slugify(company.name));
    // strip common suffixes: inc, llc, ltd, corporation, group, labs, technologies...
    const name = slugify(company.name)
      .replace(/-(inc|llc|ltd|corp|corporation|gmbh|co|group|labs|technologies|technology|tech|software|systems|digital)$/g, '');
    if (name) slugs.add(name);
  }
  return [...slugs].slice(0, 2);
}

async function fetchJson(url, timeoutMs = 12000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

// Probe a company's ATS boards to find a real posting + careers URL.
async function enrichWithAts(company) {
  const slugs = candidateSlugs(company);
  for (const slug of slugs) {
    for (const prov of ATS_PROVIDERS) {
      let data = null;
      if (prov.id === 'greenhouse') data = await fetchJson(`${prov.base}/${slug}/jobs`);
      else if (prov.id === 'lever') data = await fetchJson(`${prov.base}/${slug}?mode=json`);
      else data = await fetchJson(`${prov.base}/${slug}?includeCompensation=true`);
      if (!data) continue;
      const jobs = Array.isArray(data) ? data : data.jobs;
      if (!Array.isArray(jobs) || jobs.length === 0) continue;
      const match = jobs.find(prov.matchJob);
      const parsed = prov.parse(match || jobs[0], slug);
      if (!match) {
        // Board exists but no Android/mobile role: still hand back the careers URL.
        return { found: true, ats: prov.id, domain: company.domain || slug + '.com', careersUrl: parsed.careersUrl };
      }
      return {
        found: true,
        ats: prov.id,
        domain: company.domain || slug + '.com',
        ...parsed
      };
    }
  }
  return { found: false };
}

module.exports = { enrichWithAts, candidateSlugs };
