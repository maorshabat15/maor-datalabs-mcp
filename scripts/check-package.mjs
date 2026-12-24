// Installs the packed tarball in an empty folder and talks to it like an MCP client. node scripts/check-package.mjs <tarball>
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')); const server = JSON.parse(fs.readFileSync('server.json', 'utf8'));
assert.equal(server.version, pkg.version); assert.equal(server.packages[0].version, pkg.version);
const tag = process.env.RELEASE_TAG; if (tag) assert.equal(tag, `v${pkg.version}`, 'the tag and package.json disagree');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-')); fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
execSync(`npm install --no-audit --no-fund --silent "${path.resolve(process.argv[2])}"`, { cwd: dir, stdio: 'inherit' });
const home = path.join(dir, 'node_modules', pkg.name); const bin = path.join(home, pkg.bin[pkg.name]);
assert.ok(fs.readFileSync(bin, 'utf8').startsWith('#!/usr/bin/env node')); assert.deepEqual(fs.readdirSync(home).filter((f) => !['dist', 'LICENSE', 'README.md', 'package.json', 'node_modules'].includes(f)), []);
const c = new Client({ name: 'package-check', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [bin], env: {}, stderr: 'ignore' }));
assert.equal(c.getServerVersion().version, pkg.version); assert.equal((await c.listTools()).tools.length, 6); await c.close();
console.log(`${pkg.name}@${pkg.version} installs, starts and lists 6 tools`);
