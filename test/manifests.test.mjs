import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ACTOR_TOOLS } from '../dist/actors.js';
import { VERSION } from '../dist/server.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json')); const server = JSON.parse(read('server.json'));
test('one version and one name everywhere', () => {
  assert.equal(pkg.version, VERSION); assert.equal(server.version, VERSION); assert.equal(server.packages[0].version, VERSION); assert.equal(JSON.parse(read('package-lock.json')).version, VERSION);
  assert.equal(server.name, pkg.mcpName); assert.equal(server.packages[0].identifier, pkg.name); assert.ok(server.name.startsWith('io.github.maorshabat15/'));
});
test('the registry limits are respected and the token is marked secret', () => {
  assert.ok(server.description.length <= 100); assert.ok(server.title.length <= 100);
  const token = server.packages[0].environmentVariables.find((v) => v.name === 'APIFY_TOKEN'); assert.equal(token.isSecret, true); assert.equal(token.isRequired, true); assert.equal('value' in token || 'default' in token, false);
});
test('Smithery starts the built server with the settings it reads', () => {
  const y = read('smithery.yaml'); const src = /commandFunction: \|-\n([\s\S]*?)\n  exampleConfig/.exec(y)[1];
  const cmd = new Function(`return ${src.trim()}`)()({ apifyToken: 't' });
  assert.equal(cmd.command, 'node'); assert.ok(fs.existsSync(new URL(`../${cmd.args[0]}`, import.meta.url))); assert.deepEqual(cmd.env, { APIFY_TOKEN: 't', APIFY_MAX_CHARGE_USD: '0.5' });
});
test('the package page is complete, and the README lists every tool the server offers', () => {
  assert.ok(pkg.homepage.startsWith('https://github.com/maorshabat15/maor-datalabs-mcp')); assert.equal(pkg.repository.url, `git+${server.repository.url}.git`); assert.ok(pkg.keywords.includes('mcp-server') && new Set(pkg.keywords).size === pkg.keywords.length);
  for (const t of [...ACTOR_TOOLS.map((x) => x.tool), 'get_run_results']) assert.ok(read('README.md').includes(`\`${t}\``), t);
});
test('Glama maintainers', () => { assert.deepEqual(JSON.parse(read('glama.json')).maintainers, ['maorshabat15']); });
