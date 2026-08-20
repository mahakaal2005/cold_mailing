const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePosting, deriveDomainFromUrl } = require('./normalize');

test('derives domain from applyUrl when domain is not given', () => {
  const p = normalizePosting({ companyName: 'Acme', title: 'Android Intern', applyUrl: 'https://www.acme.com/jobs/1' }, 'weworkremotely');
  assert.equal(p.domain, 'acme.com');
});

test('builds a stable dedupeKey from domain + lowercased title', () => {
  const p = normalizePosting({ companyName: 'Acme', title: 'Android Intern', domain: 'acme.com' }, 'weworkremotely');
  assert.equal(p.dedupeKey, 'acme.com::android intern');
});

test('lowercases and trims tags/stack', () => {
  const p = normalizePosting({ companyName: 'Acme', title: 'X', tags: [' Android ', 'Kotlin'] }, 'src');
  assert.deepEqual(p.tags, ['android', 'kotlin']);
});

test('deriveDomainFromUrl returns empty string for an invalid URL', () => {
  assert.equal(deriveDomainFromUrl('not a url'), '');
});

test('blanks the domain when it resolves to the job board itself, not the employer', () => {
  const p = normalizePosting(
    { companyName: 'Acme', title: 'Android Intern', applyUrl: 'https://weworkremotely.com/listings/acme-android-intern' },
    'weworkremotely'
  );
  assert.equal(p.domain, '');
});
