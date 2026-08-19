const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchPostings, id } = require('./weworkremotely');

const SAMPLE_RSS = `<?xml version="1.0"?><rss><channel>
<item>
  <title><![CDATA[Acme Robotics: Android Engineer Intern]]></title>
  <link>https://weworkremotely.com/jobs/1-android-engineer-intern</link>
  <pubDate>Mon, 17 Aug 2026 10:00:00 +0000</pubDate>
</item>
<item>
  <title><![CDATA[Backend Developer]]></title>
  <link>https://weworkremotely.com/jobs/2-backend-developer</link>
  <pubDate>Tue, 18 Aug 2026 10:00:00 +0000</pubDate>
</item>
</channel></rss>`;

test('id is weworkremotely', () => {
  assert.equal(id, 'weworkremotely');
});

test('splits "Company: Title" from the feed title and marks internships', async () => {
  const fetchImpl = async () => ({ ok: true, text: async () => SAMPLE_RSS });
  const postings = await fetchPostings({ fetchImpl });
  assert.equal(postings.length, 2);
  assert.equal(postings[0].companyName, 'Acme Robotics');
  assert.equal(postings[0].title, 'Android Engineer Intern');
  assert.equal(postings[0].type, 'internship');
  assert.equal(postings[1].companyName, '');
  assert.equal(postings[1].type, 'full-time');
});

test('throws when the feed responds with a non-OK status', async () => {
  const fetchImpl = async () => ({ ok: false, status: 503 });
  await assert.rejects(() => fetchPostings({ fetchImpl }), /503/);
});
