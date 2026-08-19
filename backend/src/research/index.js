const { searchRemotive } = require('../features/discovery/adapters/legacy/remotive');
const { searchArbeitnow } = require('./arbeitnow');
const { searchSerpApi } = require('./serpapi');
const { searchTavily } = require('./tavily');
const { searchReddit } = require('./reddit');
const { searchHackerNews } = require('../features/discovery/adapters/legacy/hn');
const { searchHimalayas, searchRemoteOk, searchJobicy } = require('./freeboards');
const { searchInternshala } = require('./internshala');
const { enrichWithAts } = require('./ats');
const { scanAtsBoards } = require('./atsboards');
const { dedupe, toCompany, resolveEmails, isInternish } = require('./util');
const { getDb } = require('../store');

const PROVIDERS = {
  atsboards: { label: 'ATS job boards (Greenhouse/Lever/Ashby)', needsKey: false, remote: false },
  internshala: { label: 'Internshala (India internships)', needsKey: false, remote: false },
  himalayas: { label: 'Himalayas (97k jobs)', needsKey: false, remote: true },
  remotive: { label: 'Remotive', needsKey: false, remote: true },
  remoteok: { label: 'RemoteOK', needsKey: false, remote: true },
  jobicy: { label: 'Jobicy', needsKey: false, remote: true },
  arbeitnow: { label: 'Arbeitnow', needsKey: false, remote: true },
  hn: { label: 'HN Who-is-hiring', needsKey: false, remote: true },
  reddit: { label: 'Reddit hiring threads', needsKey: false, remote: true },
  serpapi: { label: 'Google Jobs (SerpAPI)', needsKey: true, remote: false },
  tavily: { label: 'Tavily Web Search', needsKey: true, remote: false }
};

const KEY_FOR = {
  atsboards: null,
  internshala: null,
  himalayas: null,
  remotive: null,
  remoteok: null,
  jobicy: null,
  arbeitnow: null,
  hn: null,
  reddit: null,
  serpapi: 'serpApiKey',
  tavily: 'tavilyKey'
};

async function runProvider(id, q, settings, maxResults) {
  if (id === 'atsboards') return scanAtsBoards({ query: q, maxResults });
  if (id === 'internshala') return searchInternshala(q, { maxResults });
  if (id === 'remotive') return searchRemotive(q, { maxResults });
  if (id === 'arbeitnow') return searchArbeitnow(q, { maxResults });
  if (id === 'reddit') return searchReddit(q, { maxResults });
  if (id === 'hn') return searchHackerNews(q, { maxResults });
  if (id === 'himalayas') return searchHimalayas(q, { maxResults });
  if (id === 'remoteok') return searchRemoteOk(q, { maxResults });
  if (id === 'jobicy') return searchJobicy(q, { maxResults });
  if (id === 'serpapi') return searchSerpApi(q, { apiKey: settings.serpApiKey, maxResults });
  if (id === 'tavily') return searchTavily(q, { apiKey: settings.tavilyKey, maxResults });
  return [];
}

async function discover({ query, sources = [], remoteOnly = true, maxResults = 30, resolveEmail = true, enrichAts = true } = {}) {
  const settings = getDb().settings.search;
  const q = query || 'Android Developer Internship';
  const useSources = sources.length ? sources : Object.keys(PROVIDERS);
  const limit = Math.min(Math.max(Number(maxResults) || 30, 1), 100);
  const jobs = [];
  const sourceCounts = {};

  await Promise.all(
    useSources.map(async (id) => {
      try {
        const found = await runProvider(id, q, settings, limit);
        sourceCounts[id] = found.length;
        jobs.push(...found);
      } catch (e) {
        console.error(`[discover] provider ${id} failed`, e.message);
        sourceCounts[id] = 0;
      }
    })
  );

  let filtered = jobs.filter((j) => (remoteOnly ? j.remote !== false : true));
  filtered = dedupe(filtered);

  const ranked = filtered
    .map((j) => ({ ...j, intern: !!j.intern || isInternish(j.title) }))
    .sort((a, b) => Number(b.intern) - Number(a.intern) || Number(b.remote) - Number(a.remote))
    .slice(0, limit);

  const companies = ranked.map((j) => toCompany(j));

  // Enrich top companies: probe Greenhouse/Lever/Ashby boards for real postings.
  if (enrichAts) {
    const cap = Math.min(companies.length, 8);
    const pool = [...companies.slice(0, cap)];
    let idx = 0;
    const worker = async () => {
      while (idx < pool.length) {
        const c = pool[idx++];
        const found = await enrichWithAts(c);
        if (found.found) {
          c.careersUrl = found.careersUrl || c.careersUrl;
          c.jobUrl = found.jobUrl || c.jobUrl;
          c.jobTitle = found.jobTitle || c.jobTitle;
          c.jobDescription = found.jobDescription || c.jobDescription;
          c.postedAt = found.postedAt || c.postedAt;
          c.intern = !!found.intern || c.intern;
          if (!c.domain && found.domain) {
            c.domain = found.domain;
            c.website = `https://${found.domain}`;
          }
          c.ats = found.ats;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  if (resolveEmail) {
    const cap = Math.min(companies.length, 25);
    for (let i = 0; i < cap; i++) {
      try {
        const { verified, guessed } = await resolveEmails(companies[i]);
        companies[i].suggestedEmails = verified;
        companies[i].guessedEmails = guessed;
      } catch (e) {
        console.error('[discover] email resolve failed', e.message);
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  return {
    query: q,
    remoteOnly,
    total: companies.length,
    companies,
    sourcesUsed: useSources.filter((id) =>
      jobs.some((j) => j.source === id || (j.source || '').startsWith(id + ':') || (id === 'atsboards' && (j.source || '').startsWith('ats:')))
    ),
    sourceCounts
  };
}

function sourcesStatus() {
  const settings = getDb().settings.search;
  return Object.entries(PROVIDERS).map(([id, meta]) => {
    const key = KEY_FOR[id];
    const configured = key ? !!settings[key] : true;
    return { id, label: meta.label, needsKey: meta.needsKey, remote: meta.remote, configured };
  });
}

module.exports = { discover, PROVIDERS, sourcesStatus };
