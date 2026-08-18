const { isInternish } = require('./util');

// Roles that are never relevant, even if they mention the searched discipline.
const HARD_WORDS = /\b(manager|director|chief|head\s*of|recruiter|sales|marketing|support|content\s*writer|content|writer|producer|coordinator|accountant|finance|hr|human\s*resources|campaign|account\s*manager|product\s*manager|product\s*management|operations|ops|customer|community|growth|business\s*development|audit|compliance|accounting|legal)\b/i;
// Design/analyst-style roles: excluded unless the title strongly matches the discipline.
const SOFT_WORDS = /\b(designer|design|ux|ui|analyst)\b/i;

const FILLER_WORDS = /\b(intern|internship|internships|job|jobs|role|position|developer|engineer|engineering|software|remote|student|summer|winter|program|trainee|co-?op|opportunit\w*|opening|hiring|2026|2025)\b/gi;

// Per-discipline keyword sets. Strong terms are specific to the role and always
// count; weak terms are broad and still filtered against non-engineering roles.
const DISCIPLINES = [
  { id: 'android', re: /\b(android|kotlin|mobile)\b/i, strong: ['android', 'kotlin'], weak: ['mobile'] },
  { id: 'ios', re: /\b(ios|swift|apple)\b/i, strong: ['ios', 'swift'], weak: ['mobile'] },
  { id: 'frontend', re: /\b(front\s*-?\s*end|react|angular|vue|javascript|typescript|web|frontend)\b/i, strong: ['react', 'angular', 'vue', 'javascript', 'typescript', 'frontend', 'front end', 'front-end'], weak: ['web'] },
  { id: 'backend', re: /\b(back\s*-?\s*end|backend|node|python|java|spring|golang|go|ruby|php|api|django)\b/i, strong: ['backend', 'back end', 'back-end', 'node', 'python', 'java', 'spring', 'golang', 'ruby', 'php', 'django'], weak: ['api', 'server'] },
  { id: 'data', re: /\b(data|machine\s*learning|ml|ai|analytics|artificial)\b/i, strong: ['machine learning', 'ml', 'data science', 'data scientist', 'data engineer', 'ai engineer', 'artificial intelligence'], weak: ['data', 'analytics', 'analyst', 'ai'] },
  { id: 'fullstack', re: /\b(full\s*-?\s*stack|fullstack)\b/i, strong: ['fullstack', 'full stack', 'full-stack'], weak: [] },
  { id: 'qa', re: /\b(qa|test|sdet|quality)\b/i, strong: ['qa', 'sdet', 'test automation', 'quality engineer', 'quality assurance'], weak: ['test', 'quality'] },
  { id: 'devops', re: /\b(devops|sre|infrastructure|infra|cloud|platform)\b/i, strong: ['devops', 'sre', 'site reliability', 'infrastructure engineer', 'cloud engineer', 'platform engineer'], weak: ['infrastructure', 'platform', 'cloud', 'infra'] },
  { id: 'security', re: /\b(security|cyber|infosec)\b/i, strong: ['security engineer', 'infosec', 'cyber'], weak: ['security'] },
  { id: 'genai', re: /\b(genai|generative\s*ai|llm)\b/i, strong: ['generative ai', 'genai', 'llm'], weak: [] }
];

function buildMatcher(query) {
  const q = (query || '').toLowerCase();
  const coreTokens = q.replace(FILLER_WORDS, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);

  // Detect which disciplines the query points at.
  const active = DISCIPLINES.filter((d) => d.re.test(q)).map((d) => d.id);
  if (active.length === 0) active.push('android');

  const strong = new Set();
  const weak = new Set();
  const addWords = (words, kind) => {
    for (const w of words) (kind === 'strong' ? strong : weak).add(w.toLowerCase());
  };
  // Core tokens from the query are strong signals.
  coreTokens.forEach((t) => strong.add(t));
  active.forEach((id) => {
    const d = DISCIPLINES.find((x) => x.id === id);
    addWords(d.strong, 'strong');
    addWords(d.weak, 'weak');
  });

  const hasAny = (title, words) => {
    for (const w of words) {
      if (w.includes(' ') ? title.includes(w) : new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(title)) {
        return true;
      }
    }
    return false;
  };

  return (jobTitle) => {
    const t = (jobTitle || '').trim();
    if (!t) return false;
    const tl = t.toLowerCase();
    const strongHit = hasAny(tl, strong);
    const weakHit = hasAny(tl, weak);
    if (!strongHit && !weakHit) return false;
    if (HARD_WORDS.test(tl)) return false;
    if (SOFT_WORDS.test(tl) && !strongHit) return false;

    // Cross-platform discipline guard: an Android query shouldn't count iOS-only
    // roles and vice versa, unless the role is explicitly cross-platform.
    const isAndroid = active.includes('android');
    const isIos = active.includes('ios');
    if (isAndroid && !isIos && /\bi\s*o\s*s\b/i.test(tl) && !hasAny(tl, ['android', 'kotlin', 'cross platform', 'cross-platform', 'mobile platform'])) return false;
    if (isIos && !isAndroid && /android/i.test(tl) && !hasAny(tl, ['ios', 'swift', 'cross platform', 'cross-platform', 'mobile platform'])) return false;

    // Hardware/field contexts where "mobile" is not a software role.
    if (weakHit && !strongHit && /antenna|starlink|hardware|rf|field|satellite|logistics|warehouse/i.test(tl)) return false;

    return true;
  };
}

// Curated list of tech companies known to run Greenhouse/Lever/Ashby boards,
// verified live (job boards return current listings). Display name mapped separately.
const BOARD_SLUGS = [
  'roblox', 'snap', 'twitch', 'shopify', 'stripe', 'vercel', 'duolingo', 'coinbase',
  'airbnb', 'lyft', 'instacart', 'dropbox', 'notion', 'figma', 'discord', 'datadog',
  'doordash', 'booking', 'zalando', 'deliveroo', 'revolut', 'wolt', 'klarna', 'monzo',
  'zapier', 'canva', 'webflow', 'linear', 'pinecone', 'retool', 'dbt', 'confluent',
  'hashicorp', 'mongodb', 'elastic', 'snowflake', 'databricks', 'spacex', 'grab',
  'rappi', 'mercado', 'nubank', 'intercom', 'mixpanel', 'amplitude', 'rippling',
  'gusto', 'brex', 'ramp', 'mercury', 'chime', 'affirm', 'sofi', 'robinhood',
  'turo', 'bird', 'lime', 'calendly', 'asana', 'gitlab', 'netlify', 'supabase',
  'railway', 'posthog', 'pinterest', 'spotify', 'soundcloud', 'square', 'plaid',
  'docusign', 'workday', 'atlassian', 'zendesk', 'hubspot', 'squarespace', 'wix',
  'openai', 'anthropic', 'perplexity', 'elevenlabs', 'adyen', 'bitwarden', 'okta',
  'neon', 'signal', 'cohere', 'deepgram', 'assemblyai', 'sentry', 'weaviate',
  'cloudflare', 'fastly', 'newrelic', 'twilio', 'roku', 'block', 'gemini', 'dropbox',
  'stackoverflow', 'reddit', 'kraken', 'cloudinary', 'bevy', 'duckduckgo'
];

const NAME_MAP = {
  roblox: 'Roblox', stripe: 'Stripe', duolingo: 'Duolingo', coinbase: 'Coinbase',
  airbnb: 'Airbnb', lyft: 'Lyft', instacart: 'Instacart', dropbox: 'Dropbox',
  notion: 'Notion', figma: 'Figma', discord: 'Discord', datadog: 'Datadog',
  doordash: 'DoorDash', deliveroo: 'Deliveroo', monzo: 'Monzo', zapier: 'Zapier',
  canva: 'Canva', linear: 'Linear', confluent: 'Confluent', hashicorp: 'HashiCorp',
  mongodb: 'MongoDB', elastic: 'Elastic', snowflake: 'Snowflake', databricks: 'Databricks',
  spacex: 'SpaceX', grab: 'Grab', nubank: 'Nubank', intercom: 'Intercom',
  mixpanel: 'Mixpanel', amplitude: 'Amplitude', rippling: 'Rippling', gusto: 'Gusto',
  brex: 'Brex', ramp: 'Ramp', mercury: 'Mercury', chime: 'Chime', affirm: 'Affirm',
  sofi: 'SoFi', robinhood: 'Robinhood', turo: 'Turo', bird: 'Bird', lime: 'Lime',
  calendly: 'Calendly', asana: 'Asana', gitlab: 'GitLab', netlify: 'Netlify',
  supabase: 'Supabase', railway: 'Railway', posthog: 'PostHog', pinterest: 'Pinterest',
  spotify: 'Spotify', plaid: 'Plaid', docusign: 'DocuSign', workday: 'Workday',
  atlassian: 'Atlassian', zendesk: 'Zendesk', hubspot: 'HubSpot', squarespace: 'Squarespace',
  wix: 'Wix', openai: 'OpenAI', anthropic: 'Anthropic', perplexity: 'Perplexity',
  elevenlabs: 'ElevenLabs', adyen: 'Adyen', bitwarden: 'Bitwarden', okta: 'Okta',
  neon: 'Neon', signal: 'Signal', cohere: 'Cohere', deepgram: 'Deepgram',
  assemblyai: 'AssemblyAI', sentry: 'Sentry', weaviate: 'Weaviate', cloudflare: 'Cloudflare',
  fastly: 'Fastly', newrelic: 'New Relic', twilio: 'Twilio', roku: 'Roku',
  block: 'Block (Square)', gemini: 'Gemini', kraken: 'Kraken', cloudinary: 'Cloudinary',
  bevy: 'Bevy', duckduckgo: 'DuckDuckGo'
};

const DOMAIN_MAP = {
  block: 'block.xyz', signal: 'signal.org', neon: 'neon.tech', supabase: 'supabase.com',
  linear: 'linear.app', vercel: 'vercel.com', confluent: 'confluent.io', hashicorp: 'hashicorp.com',
  mongodb: 'mongodb.com', elastic: 'elastic.co', databricks: 'databricks.com',
  grab: 'grab.com', nubank: 'nubank.com.br', gitlab: 'gitlab.com', netlify: 'netlify.com',
  railway: 'railway.app', posthog: 'posthog.com', docusign: 'docusign.com',
  openai: 'openai.com', elevenlabs: 'elevenlabs.io', okta: 'okta.com',
  cohere: 'cohere.com', deepgram: 'deepgram.com', sentry: 'sentry.io', weaviate: 'weaviate.io',
  cloudflare: 'cloudflare.com', fastly: 'fastly.com', newrelic: 'newrelic.com',
  roku: 'roku.com', adyen: 'adyen.com', bitwarden: 'bitwarden.com', pinecone: 'pinecone.io'
};

function companyName(slug) {
  return NAME_MAP[slug] || slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function companyDomain(slug) {
  return DOMAIN_MAP[slug] || slug + '.com';
}

const PROVIDERS = [
  {
    id: 'greenhouse',
    url: (slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
    jobs: (data) => (data && data.jobs) || [],
    match: (j, matcher) => matcher(j.title),
    parse: (j, slug) => ({
      title: j.title,
      jobTitle: j.title,
      jobUrl: j.absolute_url || `https://boards.greenhouse.io/${slug}/jobs/${j.id}`,
      careersUrl: `https://boards.greenhouse.io/${slug}`,
      jobDescription: (j.content || '').replace(/<[^>]+>/g, ' ').slice(0, 900),
      postedAt: j.updated_at ? new Date(j.updated_at).toISOString() : undefined,
      intern: isInternish(j.title),
      domain: companyDomain(slug)
    })
  },
  {
    id: 'lever',
    url: (slug) => `https://api.lever.co/v0/postings/${slug}?mode=json`,
    jobs: (data) => (Array.isArray(data) ? data : []),
    match: (j, matcher) => matcher((j.headline || '') + ' ' + (j.text || '')),
    parse: (j, slug) => ({
      title: j.headline || j.text || '',
      jobTitle: j.headline || j.text || '',
      jobUrl: j.hostedUrl || '',
      careersUrl: j.hostedUrl ? new URL(j.hostedUrl).origin + '/jobs' : `https://jobs.lever.co/${slug}`,
      jobDescription: (j.text || '').slice(0, 900),
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : undefined,
      intern: isInternish(j.headline || j.text || ''),
      domain: companyDomain(slug)
    })
  },
  {
    id: 'ashby',
    url: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`,
    jobs: (data) => (data && data.jobs) || [],
    match: (j, matcher) => matcher(j.title),
    parse: (j, slug) => ({
      title: j.title,
      jobTitle: j.title,
      jobUrl: j.jobUrl || '',
      careersUrl: j.jobUrl ? new URL(j.jobUrl).origin + '/jobs' : `https://jobs.ashbyhq.com/${slug}`,
      jobDescription: (j.descriptionHtml || j.descriptionPlain || '').replace(/<[^>]+>/g, ' ').slice(0, 900),
      postedAt: j.publishedAt ? new Date(j.publishedAt).toISOString() : undefined,
      intern: isInternish(j.title),
      domain: companyDomain(slug)
    })
  }
];

async function fetchJson(url, timeoutMs = 12000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function probeSlug(slug, matcher) {
  for (const prov of PROVIDERS) {
    const data = await fetchJson(prov.url(slug));
    const jobs = prov.jobs(data);
    if (!Array.isArray(jobs) || jobs.length === 0) continue;
    const matches = jobs.filter((j) => prov.match(j, matcher));
    if (matches.length === 0) return { slug, ats: prov.id, companies: [] };
    const companies = matches.slice(0, 3).map((j) => {
      const parsed = prov.parse(j, slug);
      return {
        name: companyName(slug),
        source: `ats:${prov.id}`,
        ats: prov.id,
        website: `https://${companyDomain(slug)}`,
        ...parsed
      };
    });
    return { slug, ats: prov.id, companies };
  }
  return { slug, ats: null, companies: [] };
}

// Scan every curated ATS board and collect companies with roles matching the query.
async function scanAtsBoards({ query = 'android intern', maxResults = 40 } = {}) {
  const matcher = buildMatcher(query);
  const out = [];
  const results = [];
  const pool = [...BOARD_SLUGS];
  let idx = 0;
  const WORKERS = 8;
  const worker = async () => {
    while (idx < pool.length) {
      const slug = pool[idx++];
      try {
        results.push(await probeSlug(slug, matcher));
      } catch (e) {
        console.error('[atsboards]', slug, e.message);
      }
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  for (const r of results) out.push(...r.companies);
  return out.slice(0, maxResults);
}

module.exports = { scanAtsBoards, BOARD_SLUGS };
