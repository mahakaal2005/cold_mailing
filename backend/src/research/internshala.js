const { isInternish } = require('./util');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Map search queries to Internshala's curated category pages. Order matters:
// the first matching rule wins.
const CATEGORY_RULES = [
  { re: /\b(android|kotlin)\b/i, slug: 'android-app-development-internship' },
  { re: /\bflutter\b/i, slug: 'flutter-development-internship' },
  { re: /\bios\b/i, slug: 'ios-app-development-internship' },
  { re: /\b(react native|react-native|mobile)\b/i, slug: 'mobile-app-development-internship' },
  { re: /\b(front\s*-?\s*end|frontend|react|angular|vue|javascript|typescript|web)\b/i, slug: 'web-development-internship' },
  { re: /\b(back\s*-?\s*end|backend|node|python|java|django|php|spring)\b/i, slug: 'backend-development-internship' },
  { re: /\b(full\s*-?\s*stack|fullstack)\b/i, slug: 'full-stack-development-internship' },
  { re: /\b(machine\s*learning|data\s*science|data\s*engineer|analytics|artificial|genai|llm)\b/i, slug: 'machine-learning-internship' },
  { re: /\b(ui\s*ux|ux|ui|design)\b/i, slug: 'ui-ux-design-internship' },
  { re: /\b(qa|quality|test)\b/i, slug: 'software-testing-internship' },
  { re: /\b(devops|sre|cloud|aws|azure|infrastructure)\b/i, slug: 'cloud-computing-internship' },
  { re: /\b(cyber|security|infosec)\b/i, slug: 'cyber-security-internship' }
];

const FALLBACK_SLUG = 'android-app-development-internship';

function categorySlugFor(query) {
  const q = (query || '').toLowerCase();
  for (const rule of CATEGORY_RULES) {
    if (rule.re.test(q)) return rule.slug;
  }
  return FALLBACK_SLUG;
}

function clean(text) {
  return (text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseListings(html) {
  const blocks = html.split('<div class="container-fluid individual_internship').slice(1);
  const out = [];
  for (const b of blocks) {
    const titleMatch = b.match(/class="job-title-href"[^>]*>(.*?)<\/a>/s);
    const companyMatch = b.match(/<p class="company-name">\s*(.*?)\s*<\/p>/s);
    const hrefMatch = b.match(/data-href='(\/internship\/detail\/[^']+)'/);
    const locMatch = b.match(/<i class="ic-16-map-pin"><\/i>\s*<span>\s*<a>(.*?)<\/a>/s);
    const stipendMatch = b.match(/<span class=['"]stipend['"]>(.*?)<\/span>/s);
    const durationMatch = b.match(/(\d+\s*(?:Months?|Weeks?))/i);
    const title = clean(titleMatch && titleMatch[1]);
    const company = clean(companyMatch && companyMatch[1]);
    if (!title || !company || !hrefMatch) continue;
    const href = hrefMatch[1];
    const detail = `https://internshala.com${href}`;
    out.push({
      title,
      company,
      jobTitle: title,
      jobUrl: detail,
      careersUrl: 'https://internshala.com/internships/',
      location: clean(locMatch && locMatch[1]) || '',
      stipend: clean(stipendMatch && stipendMatch[1]) || '',
      duration: (durationMatch && durationMatch[1]) || '',
      intern: isInternish(title) || /internship/i.test(detail),
      remote: /^\/internship\/work-from-home\//.test(href) || /work\s*from\s*home/i.test(b),
      source: 'internshala'
    });
  }
  return out;
}

async function fetchHtml(url, timeoutMs = 15000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml' }
  });
  if (!res.ok) return '';
  return res.text();
}

async function searchInternshala(query, { maxResults = 30 } = {}) {
  const slug = categorySlugFor(query);
  const url = `https://internshala.com/internships/${slug}/`;
  const html = await fetchHtml(url);
  if (!html) return [];
  const listings = parseListings(html);
  return listings.slice(0, maxResults);
}

module.exports = { searchInternshala, categorySlugFor };
