#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { VERSION, createServer } from './server.js';
if (process.argv.includes('--version')) {
    console.log(VERSION);
    process.exit(0);
}
// stdout carries the protocol, so messages for people go to stderr
if (!process.env.APIFY_TOKEN)
    console.error('maor-datalabs-mcp: APIFY_TOKEN is not set; the tools will explain how to add it.');
await createServer().connect(new StdioServerTransport());
