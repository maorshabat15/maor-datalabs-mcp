import { z } from 'zod';

export const OWNER = 'maor-data-labs';

const url = z.string().url().regex(/^https?:\/\//i, 'must start with http:// or https://');
const urls = (what: string) => z.array(url).min(1).max(50).describe(what);
const maxItems = (cap: number) => z.number().int().min(1).max(cap).default(20).describe('Maximum number of results. Every result is billed, so start small.');
const requestList = (list: string[]) => list.map((u) => ({ url: u }));

export interface ActorTool {
  tool: string;
  actor: string;
  title: string;
  description: string;
  pricePerResult: number;
  shape: z.ZodRawShape;
  toInput: (args: any) => Record<string, unknown>;
  /** Results the run may return, sent to Apify as a hard limit. */
  limit: (args: any) => number;
}

export const ACTOR_TOOLS: ActorTool[] = [
  {
    tool: 'shopify_catalog',
    actor: 'shopify-b2b-catalog-monitor',
    title: 'Shopify store catalog and price changes',
    description: 'Read the public product catalog of one or more Shopify stores: titles, prices, compare-at prices, SKUs and stock. Can flag price changes since the previous run.',
    pricePerResult: 0.002,
    shape: {
      store_urls: urls('Shopify store homepages, for example https://www.allbirds.com'),
      max_items: maxItems(1000),
      output_mode: z.enum(['product', 'variant']).default('product').describe('One row per product, or one flat row per SKU.'),
      only_discounted: z.boolean().default(false).describe('Only items whose compare-at price is above the selling price.'),
      only_available: z.boolean().default(false).describe('Only items with a variant in stock.'),
      track_changes: z.boolean().default(true).describe('Remember prices in your Apify account and mark each item as new, price_up, price_down or unchanged on the next run.'),
    },
    toInput: (a) => ({ startUrls: requestList(a.store_urls), maxItems: a.max_items, outputMode: a.output_mode, onlyDiscounted: a.only_discounted, onlyAvailable: a.only_available, trackChanges: a.track_changes }),
    limit: (a) => a.max_items,
  },
  {
    tool: 'woocommerce_catalog',
    actor: 'woocommerce-store-api-extractor',
    title: 'WooCommerce store catalog',
    description: "Read the product catalog of WooCommerce stores through their public Store API: prices, sale status, stock, categories, attributes and images. Stores that switched the Store API off return nothing.",
    pricePerResult: 0.002,
    shape: {
      store_urls: urls('WooCommerce store homepages'),
      max_items: maxItems(1000),
      include_out_of_stock: z.boolean().default(true).describe('Include products that are out of stock.'),
    },
    toInput: (a) => ({ startUrls: requestList(a.store_urls), maxItems: a.max_items, includeOutOfStock: a.include_out_of_stock }),
    limit: (a) => a.max_items,
  },
  {
    tool: 'business_leads',
    actor: 'schema-org-business-lead-extractor',
    title: 'Business details from company websites',
    description: 'Read the business details a company publishes about itself in schema.org data: name, phone, email, address, opening hours, social profiles and ratings. Sites without that data return nothing.',
    pricePerResult: 0.004,
    shape: {
      website_urls: urls('Company website homepages'),
      max_items: maxItems(1000),
      max_pages_per_site: z.number().int().min(1).max(500).default(10).describe('How many pages to scan on each website.'),
      entity_types: z.array(z.string().max(60)).max(20).default([]).describe('Optional schema.org types to keep, for example LocalBusiness or Restaurant.'),
    },
    toInput: (a) => ({ startUrls: requestList(a.website_urls), maxItems: a.max_items, maxPagesPerSite: a.max_pages_per_site, entityTypes: a.entity_types }),
    limit: (a) => a.max_items,
  },
  {
    tool: 'saas_pricing',
    actor: 'saas-pricing-plan-monitor',
    title: 'SaaS pricing plans',
    description: 'Read the plans on public SaaS pricing pages: plan names, prices, currency, annual discounts and free trial terms. Each page gives one result.',
    pricePerResult: 0.005,
    shape: { pricing_urls: urls('Pricing page addresses, for example https://linear.app/pricing') },
    toInput: (a) => ({ pricingUrls: a.pricing_urls }),
    limit: (a) => a.pricing_urls.length,
  },
  {
    tool: 'shopify_app_vendors',
    actor: 'shopify-app-store-vendor-leads',
    title: 'Shopify App Store vendors',
    description: 'Find app vendors in the public Shopify App Store by keyword or category: developer, support email, website, rating, review count and pricing plans.',
    pricePerResult: 0.005,
    shape: {
      search_terms: z.array(z.string().min(2).max(80)).max(20).default([]).describe('Keywords, for example "product reviews".'),
      category_urls: z.array(url.refine((u) => new URL(u).hostname === 'apps.shopify.com', 'must be a page on apps.shopify.com')).max(20).default([]).describe('Category or search pages on apps.shopify.com.'),
      max_items: maxItems(1000),
    },
    toInput: (a) => {
      if (!a.search_terms.length && !a.category_urls.length) throw new Error('Give at least one search term or category address.');
      return { categoryUrls: requestList(a.category_urls), searchTerms: a.search_terms, maxItems: a.max_items };
    },
    limit: (a) => a.max_items,
  },
];
