import { listing, type Listing } from "./directory";
import { publicDemo, publicDemoForecast } from "./public-demo";
import { sandboxArguments } from "../client/src/lib/test-arguments";

export const escape = (value: unknown) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const json = (value: unknown) => escape(JSON.stringify(value, null, 2));

export function detail(row: Listing & {schema: string}, origin: string) {
  const service = listing(row, origin);
  const schema = JSON.parse(row.schema);
  const demo = row.id === publicDemo.id;
  const input = demo ? publicDemo.input : sandboxArguments(schema);
  const example = demo ? publicDemoForecast(publicDemo.input.city, publicDemo.input.days) : undefined;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escape(service.name)} · HTTP and MCP | PayGate402</title>
    <meta name="description" content="${escape(service.description)}">
    <link rel="canonical" href="${origin}/services/${row.id}">
    <style>body{margin:0;color:#0f172a;font:1rem/1.6 system-ui;background:#f8fafc;overflow-wrap:anywhere}
    main{margin:auto;padding:2rem 1.2rem;max-width:48rem}a{color:#1d4ed8}h1{line-height:1.15;letter-spacing:-.04em}
    pre{padding:1rem;border-radius:.75rem;overflow:auto;background:#0f172a;color:#f1f5f9;font-size:.9rem}
    h2{font-size:1.15rem;margin-top:1.8rem}strong{font-size:1.15rem}</style></head><body>
    <main><a href="/directory">← API and MCP directory</a>
    <h1>${escape(service.name)}</h1><p>${escape(service.description)}</p>
    <p>${demo ? "Published by PayGate402 · Synthetic example" : "Seller-provided description and schema"} · ${escape(service.category)}</p>
    <strong>${escape(service.price)} test USDC per call</strong><p>Base Sepolia · eip155:84532 · x402 v2 exact</p>
    <p>Metadata check · ${service.checked ? escape(service.outcome + " at " + service.checked) : "Pending"}. An availability check does not test delivery.</p>
    <h2>HTTP</h2><a href="${service.url}">Inspect price, asset and recipient</a>
    <pre>POST ${service.url}\nContent-Type: application/json\n\n${json(input)}</pre>
    <h2>MCP over Streamable HTTP</h2><pre>${json({url: service.mcp, tool: service.name})}</pre>
    <h2>Input schema</h2><pre>${json(schema)}</pre>
    ${demo ? '<h2>Sample result</h2><pre>' + json(example) + '</pre><a href="' + publicDemo.guidePath + '">Run the testnet example</a>' : ""}
    <p>Use a payment-aware client. Review the price and recipient before signing. Save your private recovery link.
    Payment settles before execution. A failed delivery may still have a receipt. Automatic refunds are unavailable.</p>
    <a href="/docs/seller/buyer-payments">Payment and recovery guide</a></main></body></html>`;
}
