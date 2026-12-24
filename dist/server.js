import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ACTOR_TOOLS } from './actors.js';
import { ApifyClient, FINISHED } from './apify.js';
export const VERSION = '1.0.1';
const MAX_TEXT = 60_000;
/** The most one call may cost, in USD. APIFY_MAX_CHARGE_USD changes it. */
export function chargeCap(env) {
    const n = Number(env.APIFY_MAX_CHARGE_USD);
    return Number.isFinite(n) && n > 0 ? n : 0.5;
}
const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });
/** As many whole rows as fit, so the answer is always valid JSON. */
export function fit(items, max = MAX_TEXT) {
    const out = [];
    let size = 0;
    for (const i of items) {
        size += JSON.stringify(i).length + 2;
        if (size > max && out.length)
            break;
        out.push(i);
    }
    return out;
}
async function answer(client, run, offset, limit) {
    if (!FINISHED.has(run.status))
        return text(JSON.stringify({ status: run.status, run_id: run.id, next: 'The run is still working. Call get_run_results with this run_id in a minute. Do not start it again: a new run is billed again.' }, null, 2));
    const { items, total } = await client.items(run.defaultDatasetId, offset, limit);
    const rows = fit(items);
    const next = offset + rows.length;
    const body = { status: run.status, run_id: run.id, total_results: total, returned: rows.length, ...(next < total ? { next_offset: next } : {}),
        ...(run.status !== 'SUCCEEDED' && run.statusMessage ? { message: run.statusMessage } : {}),
        ...(total === 0 ? { note: 'No results. The site may not publish this kind of data, or it may block automated reading.' } : {}), results: rows };
    return text(JSON.stringify(body, null, 1), run.status !== 'SUCCEEDED' && total === 0);
}
export function createServer(o = {}) {
    const env = o.env ?? process.env;
    const cap = chargeCap(env);
    const maxWaitMs = o.maxWaitMs ?? 240_000;
    const client = () => {
        if (o.client)
            return o.client;
        const token = env.APIFY_TOKEN?.trim();
        if (!token)
            throw new Error('APIFY_TOKEN is not set. Create a token at https://console.apify.com/settings/integrations and add it to the "env" section of this server in your MCP configuration.');
        return new ApifyClient({ token });
    };
    const server = new McpServer({ name: 'maor-datalabs-mcp', version: VERSION });
    for (const t of ACTOR_TOOLS) {
        server.registerTool(t.tool, {
            title: t.title,
            description: `${t.description} Runs on your own Apify account and costs about $${t.pricePerResult} per result; one call never costs more than $${cap}.`,
            inputSchema: t.shape,
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
        }, async (args, extra) => {
            try {
                const c = client();
                const input = t.toInput(args);
                const started = await c.start(t.actor, input, { maxItems: t.limit(args), maxChargeUsd: cap });
                let step = 0;
                const progressToken = extra?._meta?.progressToken;
                const run = await c.finish(started, maxWaitMs, () => {
                    if (progressToken !== undefined)
                        void extra.sendNotification({ method: 'notifications/progress', params: { progressToken, progress: (step += 1), message: 'Waiting for the Apify run' } }).catch(() => undefined);
                });
                return await answer(c, run, 0, 200);
            }
            catch (e) {
                return text(e.message, true);
            }
        });
    }
    server.registerTool('get_run_results', {
        title: 'Results of an earlier run',
        description: 'Get the results of a run started by another tool of this server: when it was still working, or to read the next page. Starting a run again would be billed again; this is not.',
        inputSchema: {
            run_id: z.string().regex(/^[A-Za-z0-9]{8,32}$/, 'not an Apify run id').describe('The run_id returned by another tool.'),
            offset: z.number().int().min(0).default(0).describe('Where to start, from next_offset.'),
            limit: z.number().int().min(1).max(200).default(50),
        },
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, async (args) => {
        try {
            const c = client();
            const run = await c.run(args.run_id, 30);
            if (!(await c.isOurs(run)))
                return text('This run was not made by an Actor of this server.', true);
            return await answer(c, run, args.offset, args.limit);
        }
        catch (e) {
            return text(e.message, true);
        }
    });
    return server;
}
