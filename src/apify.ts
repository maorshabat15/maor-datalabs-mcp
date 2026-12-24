import { OWNER } from './actors.js';

export interface Run { id: string; actId: string; status: string; statusMessage?: string; defaultDatasetId: string; usageTotalUsd?: number }
export interface ClientOptions { token: string; fetch?: typeof fetch; baseUrl?: string; sleep?: (ms: number) => Promise<void> }
export const FINISHED = new Set(['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT']);

export class ApifyError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** A small Apify API client. The token travels only in the Authorization header, never in an address or an error. */
export class ApifyClient {
  private readonly token: string; private readonly doFetch: typeof fetch; private readonly baseUrl: string; private readonly sleep: (ms: number) => Promise<void>;
  constructor(o: ClientOptions) {
    this.token = o.token; this.doFetch = o.fetch ?? fetch; this.baseUrl = o.baseUrl ?? 'https://api.apify.com/v2';
    this.sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async call(path: string, init: { method?: string; body?: string } = {}): Promise<{ body: any; headers: Headers }> {
    let res: Response;
    try {
      res = await this.doFetch(`${this.baseUrl}${path}`, { ...init, headers: { authorization: `Bearer ${this.token}`, ...(init.body ? { 'content-type': 'application/json' } : {}) }, signal: AbortSignal.timeout(90_000) });
    } catch (e) { throw new ApifyError(`Could not reach Apify (${(e as Error).name}).`, 0); }
    const text = await res.text(); let body: any = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) {
      const detail = String(body?.error?.message ?? `HTTP ${res.status}`).split(this.token).join('***');
      if (res.status === 401) throw new ApifyError('Apify refused the token. Check APIFY_TOKEN in the MCP configuration.', 401);
      if (res.status === 402) throw new ApifyError(`Your Apify account cannot pay for this run: ${detail}`, 402);
      throw new ApifyError(`Apify: ${detail}`, res.status);
    }
    return { body, headers: res.headers };
  }

  async start(actor: string, input: unknown, o: { maxItems: number; maxChargeUsd: number }): Promise<Run> {
    const q = new URLSearchParams({ maxItems: String(o.maxItems), maxTotalChargeUsd: String(o.maxChargeUsd), waitForFinish: '45' });
    return (await this.call(`/acts/${OWNER}~${actor}/runs?${q}`, { method: 'POST', body: JSON.stringify(input) })).body.data;
  }

  async run(id: string, wait = 0): Promise<Run> { return (await this.call(`/actor-runs/${encodeURIComponent(id)}?waitForFinish=${wait}`)).body.data; }

  /** Waits for the run up to `maxWaitMs`; a longer run is returned while it is still running. */
  async finish(run: Run, maxWaitMs: number, onWait?: () => void): Promise<Run> {
    const end = Date.now() + maxWaitMs; let r = run;
    while (!FINISHED.has(r.status) && Date.now() < end) { onWait?.(); r = await this.run(r.id, 30); if (!FINISHED.has(r.status)) await this.sleep(500); }
    return r;
  }

  async items(datasetId: string, offset: number, limit: number): Promise<{ items: unknown[]; total: number }> {
    const { body, headers } = await this.call(`/datasets/${encodeURIComponent(datasetId)}/items?clean=true&format=json&offset=${offset}&limit=${limit}`);
    const items = Array.isArray(body) ? body : []; const total = Number(headers.get('x-apify-pagination-total'));
    return { items, total: Number.isFinite(total) && total > 0 ? total : offset + items.length };
  }

  /** True when the run belongs to one of this server's Actors, so the results tool cannot be used to read other data. */
  async isOurs(run: Run): Promise<boolean> { return (await this.call(`/acts/${encodeURIComponent(run.actId)}`)).body.data?.username === OWNER; }
}
