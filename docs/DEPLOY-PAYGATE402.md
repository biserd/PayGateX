# Deploy PayGate402 on Cloudflare

This configuration is for the Base Sepolia service only. Routine web improvements ship automatically after the checks below. Use the separate container and database procedure for backend changes.

Production runs at `https://paygate402.com`. The Worker serves the site, forwards API requests to a Cloudflare Container, and gives the container private access to Cloudflare D1 and Email Sending. D1 stores seller accounts and sessions, API keys, encrypted upstream credentials, operation revisions, purchase results, and receipts. The API container can restart without losing these records.

## Automatic web releases

The [hosted workflow](../.github/workflows/paygate-production-seo.yml) runs on eligible pushes to main, manual dispatch and the daily SEO schedule. GitHub-hosted Linux runners use Node 24, npm, Wrangler 4.162.0 and Chrome. The test job has no Cloudflare access. It uploads just the public assets and their verification record for one day. The separate deployment job uses the main-only GitHub environment `paygate402-web`, its `CLOUDFLARE_ACCOUNT_ID` variable and its `CLOUDFLARE_API_TOKEN` secret with Individual Workers Editor access to paygate402. Routine deployments omit the existing custom domains and preserve the API container.

For local rehearsal, install the browser runner with `npm install --prefix dist/browser --no-save playwright-core@1.65.0` and set CHROME_PATH if needed. PAYGATE_WRANGLER_CLI can point to the pinned Wrangler JavaScript entry point. Push only from a checked main checkout. GitHub runs deployment after the push.

```sh
node scripts/release-web.mjs check
git push origin HEAD:main
```

Stop on the first failure. Checks cover types, readiness, the D1 sandbox, web build, local crawl, public and seller browsers and a dry run. Deployment requires the same main revision on GitHub, a clean checkout, a recent passing check and identical assets. It checks the paths changed since the running Worker and skips duplicate uploads. It verifies the active commit, D1 health, Dashboard bundle, forecast, guide links and live crawl. Repeated verification failure restores the previous version only if the failed rollout still serves all traffic. Inspect failures in Actions before retrying. A manual run of the web workflow can reconcile an interrupted release.

## Hosted growth campaign

The [daily workflow](../.github/workflows/paygate-production-seo.yml) checks live pages, reachability, the testnet sample and SDK examples. It selects at most one missing guide link per New York calendar day from the reviewed destinations in [growth-cycle.mjs](../scripts/growth-cycle.mjs). It rechecks the gap against production, tests the proposed JSON change before pushing, and calls deployment directly. The job makes no commit if no eligible link remains. Add new reviewed destinations when new guides or tools ship. No scraped text, generated product claims, customer records or private reports are published. Select the release checkbox when dispatching to skip planning. The daily run also checks for a previously committed link missing in production and retries the gated release before selecting another link.

The independent [Cloudflare reporting Worker](../deploy/growth/worker.js) runs at 14:47 UTC without a public route. If the latest GitHub run failed, is unavailable or is over a day old, the Worker independently runs the same live crawl with a 40-request limit. It records the source and outcome in private storage. Its D1 queries return aggregate counts only. Private KV keys include `latest`, `daily/YYYY-MM-DD`, `weekly/YYYY-MM-DD`, `monthly/YYYY-MM-DD`, the primary keyword seed and bounded source hashes. The weekly monitor checks up to three public sources. Monthly coverage compares live sitemap paths to the keyword map. A testnet delivery does not establish an independent repeat buyer. The optional Worker secret `GOOGLE_READONLY_ACCOUNT` takes service account JSON with read-only access to the PayGate402 Search Console property and GA4 property. Missing integrations are reported as unknown. Never upload personal browser credentials. Changes to this separate Worker use `npx wrangler@4.162.0 deploy --keep-vars --config deploy/growth/wrangler.jsonc`. Check reports with `npx wrangler@4.162.0 kv key get latest --remote --text --binding REPORTS --config deploy/growth/wrangler.jsonc`.

## Container and database releases

1. Confirm Cloudflare marks the zone **Active**. In **Email Service → Email Sending**, onboard `auth.paygate402.com` for `signin@auth.paygate402.com`. Set `PAYGATE_SUPPORT_EMAIL` to the address that should receive contact form submissions.
2. Ensure `d1_databases[0]` in `deploy/cloudflare/wrangler.production.jsonc` points to the intended PayGate402 database. For a fresh database apply migrations before deploying. For an existing database, record the restore bookmark and image digest, check for duplicate network and transaction pairs, then suspend new purchases and drain all writers. Set PAYGATE_MAINTENANCE=1 at the edge while installing the API reader that reconstructs private URLs before applying 0003. Clear maintenance after successfully validating the database and container. Keep the directory and seller API in maintenance during this transition. Apply 0003 and 0004 before exposing the new Worker or starting its scheduled checks. Verify old links, subscription flags, limits and recovery. An older image is incompatible with scrubbed purchases. Preserve a known good compatible image for rollback. Do not use an all-at-once deployment on an existing database without rehearsing this order.

```sh
npx wrangler d1 migrations apply paygate402-production --remote --config deploy/cloudflare/wrangler.production.jsonc
```

3. Set `PAYGATE_SECRET_KEY` as a Worker secret. Generate a 32-byte random key encoded as 64 hex characters for a fresh database. Keep the existing key when redeploying against a database with credentials. The Worker passes it only to the API container.

```sh

# On a fresh install only, provision PAYGATE_SECRET_KEY with wrangler secret put first.
npm ci
npm run build
npm run deploy:paygate:production -- --config deploy/cloudflare/wrangler.production.jsonc
```

The Docker-based deploy builds the API image. To deploy a Linux image from GitHub Actions, publish its artifact to the Cloudflare registry, set `containers[0].image` to the immutable revision tag in a deployment copy of the Wrangler configuration, and pass that copy to the same deploy command. Keep the migrations directory relative to its configuration or use an absolute path.

4. Verify `/healthz` returns `{"ok":true,"database":"d1"}`. Request and redeem a sign-in email in a test inbox. Publish a tool against a safe test upstream and verify price disclosure, MCP discovery, and purchase recovery. The live release currently supports only Base Sepolia testnet USDC.
5. Confirm a page view in GA4 Realtime for its existing web stream `G-37XNGFDSN4`. Check `https://paygate402.com/sitemap.xml` in the verified Search Console Domain property.

Run `npm run test:paygate:d1` with Node.js 22 to exercise the production API and D1 schema locally on a private test chain. The PostgreSQL fixture remains available via `npm run test:paygate`.

## Post-deploy SEO checks

The production deploy command runs `npm run check:seo` after Wrangler succeeds. The check uses public HTTP requests and needs Node.js 22. It compares the live sitemap to the release route list and checks Googlebot access, indexability, canonical URLs, rendered headings, unique page metadata, internal links, the `www` redirect, and `noindex` on sign-in, Dashboard, and missing pages.

After a Cloudflare dashboard or direct Wrangler release, run `npm run check:seo` from the deployed revision. **PayGate402 SEO and web releases** runs daily at 08:20 America/New_York. Manual dispatch also runs the improvement planner. A failed crawl identifies the affected URLs and blocks proposed changes. Use [Search Console URL Inspection](https://search.google.com/search-console?resource_id=sc-domain%3Apaygate402.com) for Google's crawl and index status.

The checks call no paid APIs. Backlink research runs on demand. Log each DataForSEO task's cost under the PayGate402 project and keep the project below $5 per calendar month. Limit returned rows before each request and count the maximum quoted cost against the remaining budget.

## Public Base Sepolia sample

The [testnet demo](https://paygate402.com/docs/seller/testnet-demo) publishes one read-only forecast operation over both HTTP and MCP. It uses the existing Worker, container, D1 database, and configured Base Sepolia facilitator. The forecast fixture runs in the Worker without a weather provider. New quotes are limited to eight per client per 15 minutes and 120 across the demo per rolling 24-hour window. Recovery and signed retries retain the existing purchase behavior.

The container creates the demo operation on first startup with a reserved workspace and stable ID. Set that row's status to `paused` to stop new demo purchases while keeping existing receipts accessible. Container restarts preserve the row and its status. After deployment, run `node client/src/docs/examples/paygate402-public-demo.mjs inspect` from an installed checkout to verify live metadata on both transports without a wallet.

## Activation reporting

The production Worker records the first eligible public landing path for seven days in a first-party cookie. Recognized `utm_source` values include `github`, `linkedin`, `reddit`, `x`, `newsletter`, and `partner`. Supported `utm_campaign` values are `launch`, `x402-proxy`, `x402-quickstart`, and `x402-mcp-demo`. Share links with the appropriate tags for a campaign. Sign-in preserves the attribution on the server when the user opens the link in another browser.

Apply migration `0002_activation.sql` before deploying the API container. The daily D1 table records link sends accepted by the email provider, successful sign-ins, successful sandbox calls, and the first publish per new workspace. The cohort starts with accounts created after the migration. Daily events and the cohort use UTC. Existing workspaces lack a historical first-sign-in timestamp. The funnel is first-party and can be compared with GA4 traffic and Search Console without sending account data to Google.

```sh
npx wrangler d1 execute paygate402-production --remote --config deploy/cloudflare/wrangler.production.jsonc --command "SELECT day, event, landing_path, source, campaign, total FROM paygate_funnel_daily ORDER BY day DESC, event;"
```

Use workspaces whose first sign-in is at least seven days old for a complete seven-day activation window.

```sql
SELECT landing_path, source, campaign, count(*) AS eligible,
       sum(CASE WHEN first_published_at BETWEEN first_signed_in_at
                    AND first_signed_in_at + 604800 THEN 1 ELSE 0 END) AS published_within_7_days
FROM paygate_activation
WHERE first_signed_in_at <= unixepoch() - 604800
GROUP BY landing_path, source, campaign;
```

See [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/), [Cloudflare custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), and [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/configuration/domains/).
