import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ApifyClient } from '../dist/apify.js';
import { chargeCap, createServer, fit } from '../dist/server.js';

const TOKEN = 'test-token-not-real';
/** A pretend Apify API that records every request. */
function fake({ statuses = ['SUCCEEDED'], items = [{ title: 'A' }], owner = 'maor-data-labs', fail } = {}) {
  const calls = []; let n = 0;
  const run = () => ({ id: 'run12345678', actId: 'act1', status: statuses[Math.min(n++, statuses.length - 1)], defaultDatasetId: 'ds1' });
  const json = (b, status = 200, headers = {}) => new Response(JSON.stringify(b), { status, headers });
  const fetch = async (u, o) => {
    const url = new URL(u); calls.push({ url, method: o.method ?? 'GET', auth: o.headers.authorization, body: o.body ? JSON.parse(o.body) : null });
    if (fail) return json({ error: { message: fail.message } }, fail.status);
    if (url.pathname.includes('/datasets/')) { const off = Number(url.searchParams.get('offset')); return json(items.slice(off, off + Number(url.searchParams.get('limit'))), 200, { 'x-apify-pagination-total': String(items.length) }); }
    if (/\/acts\/[^/]+$/.test(url.pathname)) return json({ data: { username: owner } });
    return json({ data: run() });
  };
  return { calls, client: new ApifyClient({ token: TOKEN, fetch, sleep: async () => {} }) };
}
async function connect(options) {
  const [a, b] = InMemoryTransport.createLinkedPair(); const c = new Client({ name: 'test', version: '1' });
  await Promise.all([createServer(options).connect(a), c.connect(b)]); return c;
}
const body = (r) => JSON.parse(r.content[0].text);

test('starts over stdio and lists its tools without a token', async () => {
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../dist/index.js', import.meta.url))], env: {}, stderr: 'ignore' }));
  const { tools } = await c.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['business_leads', 'get_run_results', 'saas_pricing', 'shopify_app_vendors', 'shopify_catalog', 'woocommerce_catalog']);
  const r = await c.callTool({ name: 'saas_pricing', arguments: { pricing_urls: ['https://example.com/pricing'] } });
  assert.equal(r.isError, true); assert.match(r.content[0].text, /APIFY_TOKEN is not set/); await c.close();
});
test('runs the right Actor with the user token, a result limit and a cost limit', async () => {
  const f = fake(); const c = await connect({ client: f.client, env: { APIFY_MAX_CHARGE_USD: '0.2' } });
  const r = await c.callTool({ name: 'shopify_catalog', arguments: { store_urls: ['https://shop.example'], max_items: 3 } });
  const [s] = f.calls; assert.equal(s.url.pathname, '/v2/acts/maor-data-labs~shopify-b2b-catalog-monitor/runs'); assert.equal(s.method, 'POST'); assert.equal(s.auth, `Bearer ${TOKEN}`);
  assert.equal(s.url.searchParams.get('maxItems'), '3'); assert.equal(s.url.searchParams.get('maxTotalChargeUsd'), '0.2');
  assert.deepEqual(s.body, { startUrls: [{ url: 'https://shop.example' }], maxItems: 3, outputMode: 'product', onlyDiscounted: false, onlyAvailable: false, trackChanges: true });
  assert.ok(f.calls.every((x) => !x.url.href.includes(TOKEN))); assert.deepEqual(body(r).results, [{ title: 'A' }]);
});
test('every tool sends the input its Actor expects', async () => {
  const cases = { woocommerce_catalog: [{ store_urls: ['https://a.example'] }, ['startUrls', 'maxItems', 'includeOutOfStock']], business_leads: [{ website_urls: ['https://a.example'] }, ['startUrls', 'maxItems', 'maxPagesPerSite', 'entityTypes']], saas_pricing: [{ pricing_urls: ['https://a.example/pricing'] }, ['pricingUrls']], shopify_app_vendors: [{ search_terms: ['reviews'] }, ['categoryUrls', 'searchTerms', 'maxItems']] };
  for (const [name, [args, keys]] of Object.entries(cases)) { const f = fake(); const c = await connect({ client: f.client, env: {} }); const r = await c.callTool({ name, arguments: args }); assert.ok(!r.isError, name); assert.deepEqual(Object.keys(f.calls[0].body), keys, name); }
});
test('waits for a slow run, and hands back the run id when it takes too long', async () => {
  const f = fake({ statuses: ['RUNNING', 'RUNNING', 'SUCCEEDED'] }); let c = await connect({ client: f.client, env: {} });
  assert.equal(body(await c.callTool({ name: 'saas_pricing', arguments: { pricing_urls: ['https://a.example'] } })).status, 'SUCCEEDED');
  c = await connect({ client: fake({ statuses: ['RUNNING'] }).client, env: {}, maxWaitMs: 0 });
  const r = body(await c.callTool({ name: 'saas_pricing', arguments: { pricing_urls: ['https://a.example'] } })); assert.equal(r.status, 'RUNNING'); assert.equal(r.run_id, 'run12345678');
});
test('reads later pages, only from its own Actors', async () => {
  const items = Array.from({ length: 5 }, (_, i) => ({ i })); let c = await connect({ client: fake({ items }).client, env: {} });
  const r = body(await c.callTool({ name: 'get_run_results', arguments: { run_id: 'run12345678', offset: 1, limit: 2 } })); assert.deepEqual(r.results, [{ i: 1 }, { i: 2 }]); assert.equal(r.next_offset, 3);
  c = await connect({ client: fake({ owner: 'someone-else' }).client, env: {} }); assert.equal((await c.callTool({ name: 'get_run_results', arguments: { run_id: 'run12345678' } })).isError, true);
});
test('bad input never starts a run', async () => {
  const f = fake(); const c = await connect({ client: f.client, env: {} });
  for (const [name, a] of [['shopify_catalog', { store_urls: ['file:///etc/passwd'] }], ['shopify_catalog', { store_urls: [] }], ['shopify_app_vendors', {}], ['shopify_app_vendors', { category_urls: ['https://evil.example'] }]]) {
    const r = await c.callTool({ name, arguments: a }).catch(() => ({ isError: true })); assert.equal(r.isError, true, name);
  }
  assert.equal(f.calls.length, 0);
});
test('errors are clear and never show the token', async () => {
  const say = async (fail) => (await (await connect({ client: fake({ fail }).client, env: {} })).callTool({ name: 'saas_pricing', arguments: { pricing_urls: ['https://a.example'] } })).content[0].text;
  assert.match(await say({ status: 401, message: 'x' }), /refused the token/); const t = await say({ status: 400, message: `bad ${TOKEN}` }); assert.ok(!t.includes(TOKEN)); assert.match(t, /\*\*\*/);
});
test('limits', () => { assert.equal(chargeCap({}), 0.5); assert.equal(chargeCap({ APIFY_MAX_CHARGE_USD: '-1' }), 0.5); assert.equal(chargeCap({ APIFY_MAX_CHARGE_USD: '2' }), 2); assert.equal(fit([{ a: 'x'.repeat(50) }, { a: 'y'.repeat(50) }], 70).length, 1); });
