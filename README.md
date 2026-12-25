# maor-datalabs-mcp

An MCP server that lets Claude, Cursor and other MCP clients read public business data through five [Apify](https://apify.com) Actors by [Maor Data Labs](https://apify.com/maor-data-labs).

It runs on your computer over stdio, with your own Apify token. Your token is sent only to `api.apify.com`.

## Install in 30 seconds

You need [Node.js 20 or newer](https://nodejs.org), Git, and an Apify token from [console.apify.com/settings/integrations](https://console.apify.com/settings/integrations).

### Claude Desktop

Open **Settings > Developer > Edit Config**, add this, and restart Claude Desktop:

```json
{
  "mcpServers": {
    "maor-datalabs": {
      "command": "npx",
      "args": ["-y", "github:maorshabat15/maor-datalabs-mcp"],
      "env": { "APIFY_TOKEN": "YOUR_APIFY_TOKEN" }
    }
  }
}
```

### Cursor

Put the same JSON in `~/.cursor/mcp.json`, or in `.cursor/mcp.json` inside one project. Keep a project file that holds your token out of Git.

### Claude Code

```bash
claude mcp add maor-datalabs --env APIFY_TOKEN=YOUR_APIFY_TOKEN -- npx -y github:maorshabat15/maor-datalabs-mcp
```

On Windows, if `npx` does not start, use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "github:maorshabat15/maor-datalabs-mcp"]`.

## Try it

- "List the 10 discounted products on allbirds.com with the biggest markdown."
- "Compare the pricing plans of Linear and Resend."
- "Find 20 Shopify apps for product reviews, with support emails and ratings."
- "Get the phone number and address that these three company websites publish."

## Tools

| Tool | What it reads | Price per result |
| --- | --- | --- |
| `shopify_catalog` | Products, prices, discounts, SKUs and stock of Shopify stores, with price changes between runs | $0.002 |
| `woocommerce_catalog` | Products, prices, sale status and stock of WooCommerce stores with a public Store API | $0.002 |
| `business_leads` | Name, phone, email, address, hours and social profiles that company websites publish as schema.org data | $0.004 |
| `saas_pricing` | Plan names, prices, currency, annual discounts and trial terms on public pricing pages | $0.005 |
| `shopify_app_vendors` | Developers in the Shopify App Store: support email, website, rating, reviews and pricing | $0.005 |
| `get_run_results` | Results of an earlier run, or its next page | No Actor charge |

Prices were checked on 24 December 2026. The Actor's page on Apify always has the current price. Apify bills your account, not this server.

See real rows before you spend anything: [data samples](https://maorshabat15.github.io/samples/).

## Cost control

- Each call asks for 20 results unless you say otherwise (`saas_pricing` returns one result per page).
- One call can never charge more than **$0.50**. Set `APIFY_MAX_CHARGE_USD` in the `env` section to change that.
- A run that takes longer than four minutes returns a `run_id`. `get_run_results` reads it later without starting, and paying for, a second run.

## Good to know

- The Actors read public pages. Some sites publish little or block automated reading, and then you get few results or none.
- `shopify_catalog` keeps the last prices in your own Apify account so it can report changes. Pass `track_changes: false` to turn that off.
- If you collect contact details, you are responsible for using them lawfully, including privacy and anti-spam rules.

## Development

```bash
npm install
npm test        # builds, then tests against a pretend Apify API; no token and no cost
npm run scan    # fails if a key, a token or a local path is found in the repository
```

`dist/` is committed so that `npx github:...` starts without a build step.

`server.json` (MCP Registry), `glama.json` and `smithery.yaml` describe the server to MCP directories. A test keeps their version and names in step with `package.json`.

## License

MIT
