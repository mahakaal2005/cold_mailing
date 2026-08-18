const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_SETTINGS } = require('./store');

test('default daily cap is 45', () => {
  assert.equal(DEFAULT_SETTINGS.sending.dailyCap, 45);
});

test('default settings include an empty firecrawlApiKey slot', () => {
  assert.equal(DEFAULT_SETTINGS.search.firecrawlApiKey, '');
});
