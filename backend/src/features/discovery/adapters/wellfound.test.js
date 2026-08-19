const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchPostings, id } = require('./wellfound');

test('id is wellfound', () => {
  assert.equal(id, 'wellfound');
});

test('maps Firecrawl extract output to raw postings', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({
      data: {
        extract: {
          postings: [{ title: 'ML Intern', companyName: 'Pangea Labs', applyUrl: 'https://pangealabs.ai/jobs/1', location: 'Remote' }]
        }
      }
    })
  });
  const postings = await fetchPostings({ apiKey: 'fc-key', fetchImpl });
  assert.equal(postings.length, 1);
  assert.equal(postings[0].companyName, 'Pangea Labs');
  assert.equal(postings[0].type, 'internship');
});

test('throws when no apiKey is configured', async () => {
  await assert.rejects(() => fetchPostings({ fetchImpl: async () => ({}) }), /Firecrawl API key/);
});
