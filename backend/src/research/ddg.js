const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Job boards that don't reveal a real employer; skip these results.
const SKIP_HOSTS = new Set([
  'indeed.com', 'linkedin.com', 'glassdoor.com', 'ziprecruiter.com', 'monster.com',
  'simplyhired.com', 'careerbuilder.com', 'dice.com', 'jobs.net', 'jobrapido.com',
  'talent.com', 'learn4good.com', 'weworkremotely.com', 'remoteok.com', 'remotive.com',
  'arbeitnow.com', 'himalayas.app', 'jobicy.com', 'internshala.com', 'wellfound.com',
  'crossover.com', 'workingnomads.com', 'upwork.com', 'freelancer.com'
]);

function titleCase(slug) {
  return slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

function decodeDdgUrl(link) {
  try {
    const u = new URL(link);
    if (u.hostname === 'duckduckgo.com') {
      const uddg = u.searchParams.get('uddg');
      if (uddg) return decodeURIComponent(uddg);
    }
    return link;
  } catch {
    return link;
  }
}

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// Best-effort: derive a company name + canonical career URL from a posting URL.
function deriveCompany(url, title) {
  const host = hostname(url);
  const known = {
    greenhouse: 'boards-api.greenhouse.io', green: 'boards.greenhouse.io',
    lever: 'jobs.lever.co', ashby: 'jobs.ashbyhq.com', smartrecruiters: 'jobs.smartrecruiters.com',
    workable: 'apply.workable.com', teamtailor: 'careers.teamtailor.com', recruitin: 'jobs.recruitee.com'
  };
  let slug = '';
  let ats = '';
  let careersUrl = '';
  if (/greenhouse/.test(host)) { ats = 'greenhouse'; slug = url.split('/')[3] || ''; careersUrl = slug ? `https://boards.greenhouse.io/${slug}` : url; }
  else if (/lever\.co/.test(host)) { ats = 'lever'; slug = url.split('/')[3] || ''; careersUrl = slug ? `https://jobs.lever.co/${slug}` : url; }
  else if (/ashby/.test(host)) { ats = 'ashby'; slug = url.split('/')[3] || ''; careersUrl = slug ? `https://jobs.ashbyhq.com/${slug}` : url; }
  else if (/smartrecruiters/.test(host)) { ats = 'smartrecruiters'; slug = url.split('/')[3] || ''; careersUrl = slug ? `https://jobs.smartrecruiters.com/${slug}` : url; }
  else if (/workable/.test(host)) { ats = 'workable'; slug = url.split('/')[3] || ''; careersUrl = slug ? `https://apply.workable.com/${slug}` : url; }

  if (ats) {
    const name = slug && slug !== 'jobs' ? titleCase(slug) : '';
    return { name, ats, domain: '', careersUrl: careersUrl || url, jobUrl: url };
  }
  // Generic careers page: use the registrable domain as company identity.
  const parts = host.split('.');
  const base = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  return { name: titleCase(base), domain: host, careersUrl: url.replace(/\/(jobs?|careers?)(\/.*)?$/, ''), jobUrl: url };
}

function parseResults(html) {
  const out = [];
  const linkRe = /class="result__a" href="([^"]+)"/g;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const url = decodeDdgUrl(m[1]);
    const host = hostname(url);
    if (!host || SKIP_HOSTS.has(host)) continue;
    out.push(url);
  }
  return out;
}

async function fetchHtml(url, timeoutMs = 15000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': UA, 'Accept': 'text/html' }
  });
  if (!res.ok) return '';
  return res.text();
}

async function searchDuckDuckGo(query, { maxResults = 15 } = {}) {
  const q = (query || '').trim();
  const search = `${q} internship site:boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com OR site:jobs.smartrecruiters.com OR site:apply.workable.com`;
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(search)}`;
  const html = await fetchHtml(url);
  if (!html) return [];
  const links = parseResults(html);
  const out = [];
  const seen = new Set();
  for (const link of links.slice(0, 40)) {
    const { name, ats, domain, careersUrl, jobUrl } = deriveCompany(link, q);
    if (!name) continue;
    const key = (ats ? `ats:${name.toLowerCase()}` : name.toLowerCase());
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      source: 'ddg',
      ats: ats || undefined,
      jobTitle: `Open ${ats ? 'position' : 'role'} via deep-web search`,
      jobUrl,
      careersUrl,
      domain: domain || undefined,
      website: domain ? `https://${domain}` : careersUrl,
      intern: true
    });
    if (out.length >= maxResults) break;
  }
  return out;
}

module.exports = { searchDuckDuckGo, deriveCompany };
