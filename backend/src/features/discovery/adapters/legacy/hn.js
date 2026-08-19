const { deriveDomainFromUrl } = require('../../../../research/util');

const DAYS = 75;

function stripHtml(text) {
  return (text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x2F;/g, '/')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x3D;/g, '=')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCompanyName(seg) {
  let s = seg.replace(/\(YC[^)]*\)/gi, '');
  s = s.replace(/\b(remote|onsite|hybrid|relocation|intern|internship|part-time|full-time|contract)\b.*$/gi, '').trim();
  if (!s) return '';
  const parts = s.split(/\s+-\s+|\s+–\s+/);
  s = parts[0].trim();
  s = s.replace(/[|,;:.]+$/, '').trim();
  if (s.length > 2 && s.length <= 48 && /[A-Za-z]/.test(s)) return s;
  return '';
}

function findCompanyDomain(raw) {
  const urls = [...new Set((raw || '').match(/https?:\/\/[^\s)]+/g) || [])];
  for (const u of urls) {
    const d = deriveDomainFromUrl(u);
    if (d && d !== 'news.ycombinator.com' && d !== 'ycombinator.com') return d;
  }
  return '';
}

function extractEmails(text) {
  return [...new Set((text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])].slice(0, 5);
}

const CORE_TERMS = ['android', 'kotlin', 'mobile', 'flutter', 'ios', 'native', 'app'];
const FILLER = new Set(['intern', 'internship', 'internships', 'developer', 'developers', 'engineer', 'engineers', 'job', 'jobs', 'role', 'position', 'remote', 'software', 'working', 'application', 'junior', 'graduate', 'student']);

function buildQuery(userQuery) {
  const words = (userQuery || '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w && w.length > 1 && !FILLER.has(w));
  const core = words.find((w) => CORE_TERMS.includes(w)) || words[0] || 'android';
  return `${core} intern`;
}

function parseHit(h, query) {
  const storyTitle = h.story_title || '';
  if (!/who is hiring/i.test(storyTitle)) return null;
  const raw = stripHtml(h.comment_text || '');
  const lower = raw.toLowerCase();
  if (!lower.includes('android')) return null;
  const segs = raw.split('|').map((s) => s.trim());
  const firstSeg = segs[0] || '';
  const domain = findCompanyDomain(raw);
  const company = cleanCompanyName(firstSeg) || domain || (firstSeg.split(/\s+/).slice(0, 2).join(' '));
  if (!company || company.length < 3) return null;
  const role = segs[1] && segs[1].length < 60 ? segs[1] : query;
  const loc = segs[2] && segs[2].length < 60 ? segs[2] : '';
  return {
    name: company,
    title: role,
    jobUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
    location: loc,
    remote: /remote/i.test(raw) && !/on[- ]site|in[- ]person/i.test(raw),
    postedAt: h.created_at ? new Date(h.created_at).toISOString() : undefined,
    description: raw.slice(0, 1200),
    source: 'hn',
    domain,
    suggestedEmails: extractEmails(raw),
    intern: true
  };
}

async function fetchHnHits(q) {
  const since = Math.floor(Date.now() / 1000) - DAYS * 86400;
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=comment&hitsPerPage=50&numericFilters=created_at_i>${since}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'InternshipRadar/1.0' },
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) {
    console.error('[hn] http error', res.status);
    return [];
  }
  const data = await res.json();
  return data.hits || [];
}

async function searchHackerNews(query, { maxResults = 30 } = {}) {
  const queries = [buildQuery(query), 'android intern'];
  const results = [];
  for (const q of queries) {
    try {
      const hits = await fetchHnHits(q);
      for (const h of hits) {
        const r = parseHit(h, query);
        if (r) results.push(r);
      }
    } catch (e) {
      console.error('[hn] error', e.message);
    }
    if (results.length > 0) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  const uniq = [];
  const seen = new Set();
  for (const r of results) {
    const key = r.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(r);
  }
  return uniq.slice(0, maxResults);
}

module.exports = { searchHackerNews };
