const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveEmailForDomain } = require('./resolveEmail');

test('returns Hunter.io verified emails when hunterKey is set', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ data: { emails: [{ value: 'jane@acme.com', type: 'personal' }] } })
  });
  const { verified, guessed } = await resolveEmailForDomain('acme.com', { hunterKey: 'k', fetchImpl });
  assert.deepEqual(verified, ['jane@acme.com']);
  assert.deepEqual(guessed, []);
});

test('falls back to prefix guesses when MX resolves and no verified emails found', async () => {
  const resolveMx = async () => [{ exchange: 'mx.acme.com', priority: 10 }];
  const { verified, guessed } = await resolveEmailForDomain('acme.com', { resolveMx });
  assert.deepEqual(verified, []);
  assert.ok(guessed.includes('careers@acme.com'));
  assert.ok(guessed.includes('hr@acme.com'));
});

test('returns nothing when the domain has no MX record and no Hunter key', async () => {
  const resolveMx = async () => {
    throw new Error('no MX');
  };
  const { verified, guessed } = await resolveEmailForDomain('nomail.example', { resolveMx });
  assert.deepEqual(verified, []);
  assert.deepEqual(guessed, []);
});
