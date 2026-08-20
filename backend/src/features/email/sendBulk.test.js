// backend/src/features/email/sendBulk.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { bulkSend } = require('./sendBulk');

function fakePosting(id, companyId) {
  return { id, companyId, companyName: 'Acme', title: 'Intern', status: 'new' };
}

test('skips postings whose company has no resolvable email', async () => {
  const postings = [fakePosting('p1', 'c1')];
  const companies = { c1: { verifiedEmails: [], guessedEmails: [] } };
  const result = await bulkSend({
    postingIds: ['p1'],
    dryRun: true,
    dailyCap: 45,
    sentToday: 0,
    deps: {
      getPosting: (id) => postings.find((p) => p.id === id),
      getCompany: (id) => companies[id],
      setStatus: () => {},
      sendOne: async () => {}
    }
  });
  assert.equal(result.attempted, 0);
  assert.equal(result.skippedNoEmail, 1);
});

test('stops queuing sends once the daily cap would be exceeded', async () => {
  const postings = [fakePosting('p1', 'c1'), fakePosting('p2', 'c1')];
  const companies = { c1: { verifiedEmails: ['a@acme.com'], guessedEmails: [] } };
  let sent = 0;
  const result = await bulkSend({
    postingIds: ['p1', 'p2'],
    dryRun: false,
    dailyCap: 1,
    sentToday: 1,
    deps: {
      getPosting: (id) => postings.find((p) => p.id === id),
      getCompany: (id) => companies[id],
      setStatus: () => {},
      sendOne: async () => {
        sent++;
      }
    }
  });
  assert.equal(sent, 0);
  assert.equal(result.capped, 2);
});

test('a failed send does not abort the batch or lose earlier successes', async () => {
  const postings = [fakePosting('p1', 'c1'), fakePosting('p2', 'c2'), fakePosting('p3', 'c3')];
  const companies = {
    c1: { verifiedEmails: ['a@acme.com'], guessedEmails: [] },
    c2: { verifiedEmails: ['b@beta.com'], guessedEmails: [] },
    c3: { verifiedEmails: ['c@gamma.com'], guessedEmails: [] }
  };
  const statuses = [];
  const result = await bulkSend({
    postingIds: ['p1', 'p2', 'p3'],
    dryRun: false,
    dailyCap: 45,
    sentToday: 0,
    deps: {
      getPosting: (id) => postings.find((p) => p.id === id),
      getCompany: (id) => companies[id],
      setStatus: (id, status) => statuses.push([id, status]),
      sendOne: async ({ posting }) => {
        if (posting.id === 'p2') throw new Error('SMTP rejected recipient');
      }
    }
  });
  assert.equal(result.sent, 2);
  assert.equal(result.failed, 1);
  assert.deepEqual(statuses, [
    ['p1', 'emailed'],
    ['p3', 'emailed']
  ]);
});

test('marks eligible postings emailed after a successful send', async () => {
  const postings = [fakePosting('p1', 'c1')];
  const companies = { c1: { verifiedEmails: ['a@acme.com'], guessedEmails: [] } };
  const statuses = [];
  const result = await bulkSend({
    postingIds: ['p1'],
    dryRun: false,
    dailyCap: 45,
    sentToday: 0,
    deps: {
      getPosting: (id) => postings.find((p) => p.id === id),
      getCompany: (id) => companies[id],
      setStatus: (id, status) => statuses.push([id, status]),
      sendOne: async () => {}
    }
  });
  assert.equal(result.sent, 1);
  assert.deepEqual(statuses, [['p1', 'emailed']]);
});
