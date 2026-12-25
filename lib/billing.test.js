// Run: node --test lib/
// The overage invoice route adds real charges, so only the database call that knows the secret may use it.
const test = require('node:test');
const assert = require('node:assert');

const calls = [];
const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: null }) };
const supabase = { from: (table) => { calls.push(table); return chain; }, rpc: async () => ({}) };
require.cache[require.resolve('./store')] = { exports: { supabase, supabaseAuth: {} } };
const { stripeOverageInvoice } = require('./billing');

async function call(headers, secret) {
  calls.length = 0;
  if (secret === undefined) delete process.env.OVERAGE_BILLING_SECRET;
  else process.env.OVERAGE_BILLING_SECRET = secret;
  const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await stripeOverageInvoice({ headers, body: { run_id: 'zz-run' } }, res);
  return { code: res.code, body: res.body, reads: calls.length };
}

test('refuses a call without the secret, before reading anything', async () => {
  const r = await call({}, 'zz-secret');
  assert.equal(r.code, 401);
  assert.equal(r.reads, 0);
});

test('refuses a wrong secret', async () => {
  assert.equal((await call({ 'x-billing-secret': 'zz-other' }, 'zz-secret')).code, 401);
});

test('refuses every call when no secret is set on the server', async () => {
  assert.equal((await call({}, undefined)).code, 401);
  assert.equal((await call({ 'x-billing-secret': '' }, '')).code, 401);
  assert.equal((await call({ 'x-billing-secret': 'undefined' }, undefined)).code, 401);
});

test('lets the right secret through', async () => {
  const r = await call({ 'x-billing-secret': 'zz-secret' }, 'zz-secret');
  assert.equal(r.code, 200);
  assert.deepEqual(r.body, { ok: true, skipped: 'not_pending_or_unknown' });
});
