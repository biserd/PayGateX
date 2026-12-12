# Seller automation · testnet preview

Node 24 and npm 10. Use the repository CLI and sdk/seller.ts directly. Python 3.11+ has a standard-library client in sdk/paygate.py. The TS client uses the existing REST API. Neither client signs payments. These source clients inherit the repository's declared MIT license. Verify rights, naming, publisher accounts, release signing and version before distribution. No registry package is published.

```sh
npm ci
npm run --silent paygate -- init testnet > paygate.json
npm run paygate -- validate testnet paygate.json
npm run paygate -- plan testnet paygate.json
```

Set PAYGATE_API_KEY and PAYGATE_PAYOUT through your secret manager before plan. Optional bearerEnv names a secret variable. Never commit credential values, signed payloads or recovery files. Use a staging upstream. For an authorized new draft run apply testnet paygate.json --approve. Copy the returned id and revision to the top level of the manifest. Review plan before every mutation. A timeout requires status before retry.

```sh
npm run paygate -- sandbox testnet paygate.json --approve
npm run paygate -- publish testnet paygate.json --approve
npm run paygate -- status testnet paygate.json
npm run paygate -- pause testnet paygate.json --approve
```

Sandbox sends a real request. Non-GET requires --allow-write. Update the pinned revision after each change. Use --rotate for explicit token replacement. Price updates and discovery are also available through the TS client. Roll back by restoring an earlier config with the latest id and revision, running rollback testnet paygate.json --approve, retesting and explicitly republishing. Changing payout requires Dashboard confirmation. Secrets cannot be diffed. Plan compares public config, not encrypted values. Never run parallel initial creates. Restrict CI to validate and plan on trusted branches and use an approved environment with a single writer for mutations. The CLI only accepts testnet.

## Webhook preview

PAYGATE_WEBHOOKS=1 in a sandbox container enables PUT /api/seller/v1/operations/{id}/webhook with a JSON destination field set to an HTTPS URL. The response returns a signing secret once. PUT again rotates it and invalidates undelivered jobs from the old version. Set destination to null to disable. GET lists the last 30 delivery records. Messages include a random event ID, kind, operation, optional purchase ID and environment. The receiver must verify HMAC-SHA256 over the decimal webhook-timestamp, a period and the exact UTF-8 body using webhook-signature. See validWebhook in server/cloudflare/hooks.ts. Accept only a five-minute skew and atomically insert each event ID into a unique receiver inbox before work. Return a 2xx on duplicates. Dispatch uses a 60-second lease and up to five attempts with exponential delay. Dead jobs require operator review. Test receiver clock skew, secret lifecycle and external delivery before enabling. The in-container timer runs only while awake. No durable wake-up guarantee or refund webhook exists.

## Reference applications

scripts/paygate-demo.ts is an executable workflow for the REST, OpenAPI-to-MCP, buyer and lost-response cases. scripts/paygate-sandbox.ts implements the two isolated servers and three authenticated portfolio fixtures. No production keys or remote paid calls are required. For hosted metadata run node client/src/docs/examples/paygate402-public-demo.mjs inspect. The AIHackr Markdown fixture exercises the extraction API contract without invoking an inference engine or purchasing credits. See [x402 developer docs](https://docs.x402.org/) for wire behavior.
