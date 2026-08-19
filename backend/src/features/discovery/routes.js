const router = require('express').Router();
// Required at module top-level (not lazily inside the handler): the route
// test mocks './service' by monkeypatching Module.prototype.require only
// around the `require('./routes')` call, then restoring it immediately
// afterward. A require inside the handler body would run later, at request
// time, after the patch is already restored, and would silently load the
// real service module instead of the mock. Top-level require runs while the
// patch is still active.
const { runDiscovery } = require('./service');
const { getDb, load } = require('../../store');
const { legacyAdapters } = require('./adapters/legacy');
const weworkremotely = require('./adapters/weworkremotely');
const wellfound = require('./adapters/wellfound');

router.post('/run', async (req, res) => {
  try {
    // server.js normally calls store.load() once at process startup, before any
    // route is reachable, so getDb() is populated by the time requests arrive in
    // production. But nothing in this feature's own require chain guarantees that
    // (e.g. this router mounted/tested standalone, or mounted before server.js's
    // load() call), so guard defensively rather than assume it already ran.
    const db = getDb() || load();
    const settings = db.settings.search;
    const result = await runDiscovery({
      adapters: [...legacyAdapters, weworkremotely, wellfound],
      settings: { hunterKey: settings.hunterKey, firecrawlApiKey: settings.firecrawlApiKey }
    });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
