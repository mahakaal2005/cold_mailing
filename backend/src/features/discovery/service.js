// backend/src/features/discovery/service.js
const { normalizePosting } = require('./normalize');
const { dedupePostings } = require('./dedupe');
const postingsStore = require('../postings/store');
const companiesStore = require('../companies/store');
const { ensureCompanyWithEmail } = require('../companies/service');
const cache = require('./cache');

const FIRECRAWL_TTL_MS = 6 * 60 * 60 * 1000;
const FIRECRAWL_ADAPTER_IDS = new Set(['wellfound']);

let activeDiscovery = false;

async function runAdapter(adapter, settings) {
  if (FIRECRAWL_ADAPTER_IDS.has(adapter.id)) {
    const cached = cache.get(adapter.id, FIRECRAWL_TTL_MS);
    if (cached) return { raw: cached, cached: true };
    try {
      const raw = await adapter.fetchPostings({ apiKey: settings.firecrawlApiKey });
      cache.set(adapter.id, raw);
      return { raw, cached: false };
    } catch (e) {
      const stale = cache.getStale(adapter.id);
      if (stale) return { raw: stale, cached: true, staleFallback: true };
      throw e;
    }
  }
  const raw = await adapter.fetchPostings({});
  return { raw, cached: false };
}

async function runDiscovery({ adapters, settings = {} } = {}) {
  // Two overlapping runs would both call companiesStore.load() partway through,
  // replacing the store's shared in-memory data object out from under whichever
  // run is still writing to it, silently dropping company/email resolution work.
  if (activeDiscovery) {
    throw new Error('A discovery run is already in progress. Wait for it to finish before starting another.');
  }
  activeDiscovery = true;

  try {
    // companies/store.js is used transitively via ensureCompanyWithEmail, but nothing
    // in the app currently calls companiesStore.load() before that happens (unlike
    // postingsStore, which callers load explicitly). Load it here so the store's
    // in-memory data isn't null when companies/store.js reads it.
    companiesStore.load();

    const perAdapter = {};
    const allNormalized = [];

    await Promise.all(
      adapters.map(async (adapter) => {
        try {
          const { raw, cached } = await runAdapter(adapter, settings);
          const normalized = raw.map((r) => normalizePosting(r, adapter.id));
          allNormalized.push(...normalized);
          perAdapter[adapter.id] = { count: normalized.length, cached, error: null };
        } catch (e) {
          perAdapter[adapter.id] = { count: 0, cached: false, error: e.message };
        }
      })
    );

    const deduped = dedupePostings(allNormalized);

    for (const posting of deduped) {
      const company = await ensureCompanyWithEmail(
        { name: posting.companyName, domain: posting.domain },
        { hunterKey: settings.hunterKey }
      );
      postingsStore.upsert({ ...posting, companyId: company.id });
    }
    await postingsStore.persist();
    await companiesStore.persist();
    await cache.persist();

    return { total: deduped.length, perAdapter };
  } finally {
    activeDiscovery = false;
  }
}

module.exports = { runDiscovery };
