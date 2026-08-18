const test = require('node:test');
const assert = require('node:assert/strict');
const { dedupePostings } = require('./dedupe');

test('collapses postings sharing a dedupeKey, keeping the first', () => {
  const list = [
    { dedupeKey: 'acme.com::android intern', source: 'weworkremotely' },
    { dedupeKey: 'acme.com::android intern', source: 'wellfound' },
    { dedupeKey: 'acme.com::backend intern', source: 'weworkremotely' }
  ];
  const out = dedupePostings(list);
  assert.equal(out.length, 2);
  assert.equal(out[0].source, 'weworkremotely');
});

test('drops entries with no dedupeKey', () => {
  const out = dedupePostings([{ dedupeKey: '' }, { dedupeKey: 'a::b' }]);
  assert.equal(out.length, 1);
});
