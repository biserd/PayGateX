import type { ReactNode } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DocSection } from "./docsData";
import mcpClientExample from "./examples/x402-mcp-client.mjs?raw";
import demoClientExample from "./examples/paygate402-public-demo.mjs?raw";
import { publicDemo } from "@shared/public-demo";
import { siteOrigin } from "@shared/public-pages";

const linkStyle = "font-medium text-blue-700 underline underline-offset-4 hover:text-blue-900";

const exampleOperation = JSON.stringify({
  config: {
    name: "weather_forecast",
    description: "Find a forecast by city",
    url: "https://weather.example.com/forecast/{city}",
    method: "GET",
    price: "0.02",
    payTo: "0x1111111111111111111111111111111111111111",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { city: { type: "string" }, days: { type: "integer", minimum: 1 } },
      required: ["city", "days"],
    },
    mappings: [
      { input: "city", in: "path", name: "city" },
      { input: "days", in: "query", name: "days" },
    ],
  },
}, null, 2);

const publishExample = [
  "set -eu",
  'api="https://paygate402.com/api/seller/v1/operations"',
  "",
  "seller_request() {",
  '  curl --silent --show-error --fail-with-body \\',
  '    -H "Authorization: Bearer $SELLER_KEY" \\',
  "    -H 'Content-Type: application/json' \\",
  '    "$@"',
  "}",
  "",
  'draft=$(seller_request "$api" --data-binary @operation.json)',
  'id=$(printf "%s" "$draft" | jq -er .id)',
  'revision=$(printf "%s" "$draft" | jq -er .revision)',
  "",
  "test_body=$(jq -n --argjson revision \"$revision\" '{revision: $revision, input: {city: \"Sofia\", days: 2}}')",
  'test_result=$(seller_request "$api/$id/test" --data "$test_body")',
  'printf "%s" "$test_result" | jq -e ".ok == true"',
  "",
  "publish_body=$(jq -n --argjson revision \"$revision\" '{revision: $revision}')",
  'published=$(seller_request "$api/$id/publish" --data "$publish_body")',
  'printf "%s" "$published" | jq "{id, revision, connection}"',
].join("\n");

function GuideSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="min-w-0 scroll-mt-24 space-y-3">
      <h2 className="text-2xl font-semibold text-slate-950">{title}</h2>
      {children}
    </section>
  );
}

function Example({ label, code }: { label: string; code: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950 text-slate-100">
      <figcaption className="border-b border-slate-700 px-4 py-2 text-sm font-medium">{label}</figcaption>
      <pre aria-label={label} tabIndex={0} className="overflow-x-auto p-4 text-sm leading-6"><code>{code}</code></pre>
    </figure>
  );
}

function ReferenceTable({ columns, rows }: { columns: [string, string]; rows: [string, ReactNode][] }) {
  return (
    <Table>
      <TableHeader className="bg-slate-50">
        <TableRow>
          {columns.map(column => <TableHead key={column} scope="col">{column}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([name, detail]) => (
          <TableRow key={name}>
            <TableCell className="min-w-36 align-top font-medium text-slate-950"><code>{name}</code></TableCell>
            <TableCell className="align-top leading-relaxed">{detail}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SellerApiGuide() {
  return (
    <div className="space-y-9 leading-relaxed text-slate-700">
      <p>For your first operation, <a href="/docs/seller/dashboard" className={linkStyle}>publish an API from the Dashboard</a> to see the setup, sandbox call, and connection links.</p>
      <GuideSection id="get-an-api-key" title="Get an API key">
        <p><a className={linkStyle} href="/auth">Sign in with your email</a>, then create a key under <a className={linkStyle} href="/api-keys">Dashboard → API keys</a>. Save the key when it appears and store it as <code>SELLER_KEY</code> in your CI secret store. You can revoke it from the same page.</p>
        <p>Send <code>Authorization: Bearer $SELLER_KEY</code> with each automation request and <code>Content-Type: application/json</code> for JSON bodies. A key can change operations, prices, and payout addresses in its workspace. The Dashboard uses the same API with your sign-in session.</p>
      </GuideSection>

      <GuideSection id="configure-an-operation" title="Configure an operation">
        <p>Enter an operation manually or send an OpenAPI 3.0 or 3.1 JSON or YAML <code>document</code>, <code>path</code>, and <code>method</code> to <code>POST /import</code>. The import returns an editable draft configuration. Add your price, payout address, and any upstream credentials before creating the draft. The importer supports inline path and query parameters and inline JSON object request bodies. Use local component references only. External references, recursive schemas and YAML aliases are rejected.</p>
        <p>Use a public HTTPS endpoint on port 443. Map each typed input to a path, query, or JSON body field. Use query mappings for query parameters and keep them out of the endpoint URL. Path inputs must be required, and GET operations cannot have body mappings. The per-call price is a positive USDC string with up to six decimal places. Use a nonzero EVM wallet address you control for payouts on Base Sepolia.</p>
        <p>The API accepts <code>auth</code> with <code>type</code> set to <code>none</code>, <code>bearer</code> with a <code>value</code>, or <code>header</code> with an <code>x-*</code> header name and <code>value</code>. For an API key header, inject an object such as <code>{'{ "type": "header", "header": "X-API-Key", "value": "..." }'}</code> from your CI secret store at runtime. PayGate402 encrypts credentials server-side and returns only <code>hasAuth</code>.</p>
      </GuideSection>

      <GuideSection id="test-and-publish" title="Test and publish from CI">
        <p>Save this example as <code>operation.json</code> and replace the upstream URL and payout address. Adjust the test arguments to match your API. The sandbox test calls your actual upstream without payment. Use a test upstream or safe inputs for any operation that can change data.</p>
        <Example label="operation.json" code={exampleOperation} />
        <p>With <code>curl</code>, <code>jq</code>, and <code>SELLER_KEY</code> available, create the draft, confirm its sandbox test passed, and publish it. The publish response includes the HTTP URL, MCP URL, and MCP tool name in <code>connection</code>.</p>
        <Example label="Create, test, and publish" code={publishExample} />
      </GuideSection>

      <GuideSection id="endpoint-reference" title="Endpoint reference">
        <p>Paths below are relative to <code className="break-all">https://paygate402.com/api/seller/v1/operations</code>. Use the latest integer <code>revision</code> with every write to an existing operation. After HTTP 409, fetch the operation again and review its current configuration before retrying.</p>
        <ReferenceTable columns={["Method and path", "Request and result"]} rows={[
          ["GET /", "List the workspace’s operations."],
          ["POST /import", <><code>{'{document, path, method}'}</code> returns partial configuration for one OpenAPI operation.</>],
          ["POST /", <><code>{'{config, auth?}'}</code> creates a draft and returns its ID and revision.</>],
          ["GET /:id", <>Read configuration, status, current revision, and <code>hasAuth</code>.</>],
          ["PUT /:id", <><code>{'{config, revision, auth?}'}</code> replaces the configuration and returns the operation to draft. Include <code>confirmPayTo</code> with the exact new address for payout changes. Omit <code>auth</code> to keep credentials on the same upstream origin, or set <code>{'{type: "none"}'}</code> to remove them.</>],
          ["POST /:id/test", <><code>{'{revision, input}'}</code> runs an unpaid upstream call and returns <code>ok</code>, <code>upstreamStatus</code>, and the successful result when available.</>],
          ["POST /:id/publish", <><code>{'{revision}'}</code> publishes a tested revision and returns connection details.</>],
          ["PATCH /:id/price", <><code>{'{revision, price}'}</code> updates the per-call price while retaining an existing successful test.</>],
          ["GET /:id/discovery", "Validate private Bazaar declarations for HTTP and MCP. This does not submit a listing."],
          ["POST /:id/pause", <><code>{'{revision}'}</code> removes the operation from discovery and stops new purchases. Customers can still retrieve results and receipts for settled purchases.</>],
          ["GET /:id/activity", <>Read call and failure counts, the latest 30 attempts, and settled revenue in <code>revenueAtomic</code>. One USDC equals 1,000,000 atomic units.</>],
        ]} />
        <p>Share the published links with your customers so they can <a href="/docs/seller/buyer-payments" className={linkStyle}>check the price, pay, and recover results</a>.</p>
      </GuideSection>
    </div>
  );
}

function TestnetDemoGuide() {
  const http = siteOrigin + "/x402/tools/" + publicDemo.id;
  const mcp = siteOrigin + "/mcp/" + publicDemo.id;
  return (
    <div className="space-y-9 leading-relaxed text-slate-700">
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-5">
        <p>Request a synthetic weather forecast for Sofia or Lisbon. Both HTTP and MCP cost <strong>{publicDemo.price} test USDC per call on Base Sepolia</strong>. Inspect the tool and price without a wallet or PayGate402 account.</p>
        <a href={http} className={linkStyle}>Inspect the live HTTP price and inputs</a>
      </div>
      <GuideSection id="connect" title="Connect to the sample">
        <ReferenceTable columns={["Transport", "Connection"]} rows={[
          ["HTTP", <><code className="break-all">{http}</code><p>Send JSON with POST. An unsigned request returns HTTP 402.</p></>],
          ["MCP", <><code className="break-all">{mcp}</code><p>Use Streamable HTTP and call <code>{publicDemo.name}</code>. A standard MCP client can list the tool and its price.</p></>],
          ["Arguments", <code>{JSON.stringify(publicDemo.input)}</code>],
          ["Test USDC recipient", <code className="break-all">{publicDemo.payTo}</code>],
        ]} />
      </GuideSection>
      <GuideSection id="make-a-call" title="Run a testnet payment">
        <p>Use Node.js 22. Save the client below as <code>paygate402-public-demo.mjs</code> in a local folder. Run <code>inspect</code> to check both transports before authorizing a payment.</p>
        <Example label="Install and check metadata" code={"npm install @modelcontextprotocol/sdk@1.32.2 @x402/core@2.31.0 @x402/evm@2.31.0 @x402/fetch@2.31.0 @x402/mcp@2.31.0 viem@2.46.2\nnode paygate402-public-demo.mjs inspect"} />
        <p>Fund a dedicated test wallet with <a className={linkStyle} href="https://faucet.circle.com/">Base Sepolia test USDC</a> and load its private key as <code>BUYER_TEST_KEY</code> in your local environment. Each command below authorizes one {publicDemo.price} test-USDC call.</p>
        <Example label="Make one paid sample call" code={"# HTTP\nnode paygate402-public-demo.mjs http\n\n# MCP\nnode paygate402-public-demo.mjs mcp"} />
        <details className="space-y-3">
          <summary className="cursor-pointer font-medium text-blue-700">Show the HTTP and MCP client script</summary>
          <Example label="paygate402-public-demo.mjs" code={demoClientExample.trim()} />
        </details>
      </GuideSection>
      <GuideSection id="recover" title="Retrieve the original result and receipt">
        <p>The client saves a private recovery file before signing. Use that file after a disconnect to check the same purchase without another payment. Keep the recovery file out of shared folders and source control.</p>
        <Example label="Recover an existing purchase" code="node paygate402-public-demo.mjs recover paygate402-purchase-<purchase-id>.json" />
        <p>Review the <a href="/docs/seller/buyer-payments#recover-a-purchase" className={linkStyle}>purchase states</a> if the receipt or result is still pending, or <a href="/#try-demo" className={linkStyle}>run the free browser simulation</a> to see an example with no wallet.</p>
      </GuideSection>
    </div>
  );
}

function BuyerPaymentsGuide() {
  return (
    <div className="space-y-9 leading-relaxed text-slate-700">
      <p><a href={publicDemo.guidePath} className={linkStyle}>Try the live Base Sepolia demo</a> using the same sample over HTTP and MCP.</p>
      <GuideSection id="base-sepolia-mcp" title="Run an x402 MCP call on Base Sepolia">
        <p>Use Node.js 22 and a dedicated test wallet funded with Base Sepolia test USDC. <a className={linkStyle} href="/docs/seller/dashboard">Publish a test operation</a> to get an MCP URL and tool name. Copy the payout address and arguments from your configuration. For a forecast operation at 0.02 USDC, set <code>MAX_USDC=0.02</code> and <code>TOOL_INPUT={'{"city":"Sofia","days":2}'}</code>.</p>
        <Example label="Install the client packages" code="npm install @modelcontextprotocol/sdk@1.32.2 @x402/core@2.31.0 @x402/evm@2.31.0 @x402/mcp@2.31.0 viem@2.46.2" />
        <p>Save the example as <code>x402-mcp-client.mjs</code>. Set <code>MCP_URL</code>, <code>TOOL_NAME</code>, <code>TOOL_INPUT</code>, <code>PAY_TO</code>, and <code>MAX_USDC</code> in your local environment. Load <code>BUYER_TEST_KEY</code> from your local secret store. Run <code>node x402-mcp-client.mjs</code>.</p>
        <Example label="Payment-aware MCP client for Base Sepolia" code={mcpClientExample.trim()} />
        <p>The client lists the tool and input schema, approves a quote within your price limit, then reads the result and receipt from the same purchase. A successful result has state <code>succeeded</code> and a settlement transaction in <code>receipt.transaction</code>. The recovery URL contains a private credential.</p>
      </GuideSection>
      <GuideSection id="pay-for-a-call" title="Preview and pay for a call">
        <ol className="list-decimal space-y-3 pl-5">
          <li>Open the published HTTP URL with <code>GET</code> to view its input schema, price, network, and payout address. Over MCP, use <code>tools/list</code> to view the tool, schema, and price.</li>
          <li>Send the input as JSON to the HTTP URL with <code>POST</code>, or send the arguments with MCP <code>tools/call</code>. The HTTP response has status <code>402</code> and a <code>PAYMENT-REQUIRED</code> header. MCP returns the x402 challenge in the tool result.</li>
          <li>Save the challenge’s <code>resource.url</code> before retrying. This private recovery URL includes a purchase ID and a recovery credential. Keep it out of logs and shared messages.</li>
          <li>Use an x402 v2 payment-aware client funded with Base Sepolia USDC. HTTP retries send <code>PAYMENT-SIGNATURE</code> and MCP retries use <code>_meta["x402/payment"]</code>. The paid response includes settlement as <code>PAYMENT-RESPONSE</code> or <code>_meta["x402/payment-response"]</code>, plus the purchase ID, state, receipt, and any available result.</li>
        </ol>
      </GuideSection>

      <GuideSection id="recover-a-purchase" title="Recover a purchase">
        <p>Recovery access expires 30 days after the quote. If you disconnect, read the private recovery URL with <code>GET</code> to retrieve the result and receipt. You can also repeat the original request with the same payment and arguments. A new unsigned call creates a new quote. Quotes expire after five minutes or when the seller changes the operation’s revision or pauses it.</p>
        <ReferenceTable columns={["Purchase state", "Next step"]} rows={[
          ["settling, fulfilling", "Poll the recovery URL."],
          ["paid, retryable", <>Send <code>POST</code> to the recovery URL with <code>/resume</code> appended to continue without paying again.</>],
          ["upstream_unknown", <>Send <code>POST</code> to the recovery URL with <code>/reconcile</code> appended. A mutating operation needs a confirmed outcome before it can retry.</>],
          ["payment_unknown", <>Send <code>POST</code> to the recovery URL with <code>/reconcile</code> appended to look for the exact transfer on-chain without rebroadcasting it.</>],
          ["succeeded, failed", "Read the stored result or failure and its receipt. A terminal upstream failure on a paid call returns HTTP 424 and keeps the receipt."],
        ]} />
        <p>Sellers can add a same-origin <code>statusUrl</code> for a mutating operation. PayGate402 sends <code>Idempotency-Key</code> with the purchase ID to the upstream and looks up the outcome with <code>?purchaseId=</code>. Return a JSON state of <code>succeeded</code> with a <code>result</code>, <code>failed</code>, <code>pending</code>, or <code>not_executed</code>. Return <code>not_executed</code> only when the original request can no longer commit.</p>
      </GuideSection>

      <GuideSection id="client-compatibility" title="Client compatibility">
        <p>Sandbox purchases were verified with <code>@x402/fetch</code> 2.31.0 over HTTP and <code>@x402/mcp</code> 2.31.0 with <code>@modelcontextprotocol/sdk</code> 1.32.2 over Streamable HTTP. An ordinary MCP client can discover the tool. A payment-aware client is required to sign the challenge and complete the purchase.</p>
        <p>The hosted release supports x402 v2 exact payments with Base Sepolia testnet USDC. Mainnet payments and automatic refunds are unavailable. ChatGPT plugin payment compatibility is unverified.</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <a href="/directory" className={linkStyle}>Browse published tools</a>
          <a href="/docs/seller/api" className={linkStyle}>Automate API setup</a>
        </div>
      </GuideSection>
    </div>
  );
}

function DashboardGuide() {
  return (
    <div className="space-y-8 leading-relaxed text-slate-700">
      <p>Bring an HTTPS endpoint you control, realistic test inputs, and an EVM address for Base Sepolia test USDC. <a href="/auth" className={linkStyle}>Connect your API</a> using a one-time email link.</p>
      <GuideSection id="connect" title="Connect and price your API">
        <p>In <strong>Paid tools</strong>, select <strong>New operation</strong>. Enter your endpoint manually or choose <strong>Import OpenAPI</strong>. Paste JSON or YAML, review the compatibility report and click <strong>Use this operation</strong> to populate the inputs and mappings.</p>
        <p>Add a description, price per call, and payout wallet. Use <strong>Upstream authentication</strong> if your API requires a credential. Choose <strong>Save draft</strong> to open the sandbox. Read the <a href="/docs/seller/api-monetization" className={linkStyle}>API pricing models guide</a> for context on choosing a price.</p>
      </GuideSection>
      <GuideSection id="test" title="Run a sandbox call">
        <p>Review <strong>Sample arguments (JSON)</strong>. Replace suggested values with test inputs your upstream accepts, then click <strong>Run sandbox call</strong>. This calls your upstream without payment. For endpoints that write data, use a test environment.</p>
        <Example label="Sample arguments" code={'{\n  "city": "Sofia",\n  "days": 2\n}'} />
        <p>After a successful result, choose <strong>Continue to publish</strong>. If the test fails, check the displayed error and correct your inputs or configuration.</p>
      </GuideSection>
      <GuideSection id="publish" title="Publish and copy the HTTP and MCP links">
        <p>Click <strong>Publish tool</strong> and copy the HTTP endpoint or MCP server URL and tool name. Opening the HTTP endpoint with GET shows the price and schema. Use the <a href="/docs/seller/buyer-payments#base-sepolia-mcp" className={linkStyle}>x402 MCP testnet guide</a> to make a paid test call and recover its receipt.</p>
      </GuideSection>
      <p><a href="/auth" className={linkStyle}>Connect your API</a> · <a href="/docs/seller/api" className={linkStyle}>Automate the same steps from CI</a></p>
    </div>
  );
}

function MonetizationGuide() {
  return (
    <div className="space-y-8 leading-relaxed text-slate-700">
      <p>Choose a billing model based on who calls your API and how often. An occasional caller may want to buy a single response. A team with predictable traffic may want an allowance or a monthly invoice.</p>
      <GuideSection id="billing-models" title="Choose a way to charge for API access">
        <ReferenceTable columns={["Model", "When it fits"]} rows={[
          ["Per call", "Each response has a clear unit of value and customers can authorize payment on demand."],
          ["Prepaid credits", "Repeat customers want a spending limit and can fund their balance in advance."],
          ["Subscription", "Customers pay for predictable access, an included allowance, or ongoing support."],
          ["Metered invoicing", "B2B customers need consolidated invoices or usage-based contracts."],
        ]} />
      </GuideSection>
      <GuideSection id="price-a-call" title="Set a price and test the purchase">
        <p>Start with a read-only operation. Account for the upstream cost, failed calls, support, and the volume you expect. Make the price and required inputs visible before payment, then verify how a caller can recover a paid response after a disconnect.</p>
        <p>PayGate402 supports per-call x402 testing with Base Sepolia USDC. <a href="/#try-demo" className={linkStyle}>Try a sample call</a>, then use the <a href="/docs/seller/dashboard" className={linkStyle}>Dashboard walkthrough</a> to test your own HTTPS endpoint.</p>
      </GuideSection>
    </div>
  );
}

export const sellerDocs: DocSection = {
  title: "API setup and payments",
  slug: "seller",
  description: "Automate operations, publish HTTP and MCP tools, and recover paid calls.",
  pages: [
    {
      slug: "inspect", title: "Inspect an x402 API before signing",
      summary: "Compare the HTTP resource, exact amount and Base Sepolia asset before you approve a payment.",
      content: <GuideSection id="read-terms" title="Start with a free metadata request">
        <p>Use GET on the published HTTP endpoint. This reads its schema without creating a purchase. Check the seller address against a trusted source. For the synthetic forecast, run this in a shell.</p>
        <pre className="overflow-auto">curl -fsS https://paygate402.com/x402/tools/36fb313b-c571-4616-b551-019e8a66b7ef</pre>
        <p>Expect an exact offer on <code>eip155:84532</code>. The amount string <code>20000</code> corresponds to 0.02 test USDC at six decimals. Compare the asset contract with the Circle list. A different recipient, network or amount is a reason to stop.</p>
        <p>For a purchase, POST valid arguments and read the Base64-encoded <code>PAYMENT-REQUIRED</code> header. Keep its resource URL private. Use the <a href="/tools/x402-validator">validator</a> for GET-only inspection.</p>
        <a href="https://github.com/x402-foundation/x402/blob/main/specs/transports-v2/http.md">HTTP v2 transport specification</a>
      </GuideSection>,
    },
    {
      slug: "recovery", title: "Recover a paid API call after a disconnect",
      summary: "Use the original receipt to distinguish a settlement delay from a delivery failure.",
      content: <GuideSection id="original" title="Keep the original purchase">
        <p>Save the private purchase URL before payment. The <a href="/docs/seller/testnet-demo">buyer script</a> writes a recovery file. From the working directory, replace the filename with the file it created.</p>
        <pre className="overflow-auto">node paygate402-public-demo.mjs recover ./purchase.json</pre>
        <p>A succeeded purchase returns the stored response. For a failed delivery, retain the receipt and contact the publisher with the purchase ID. Never send the private URL. Access expires after 30 days.</p>
        <p>When settlement is unknown, reconcile the original purchase. Never sign a second transfer to resolve a timeout. A mutation can resume only if the upstream confirms it did not run. See the <a href="/docs/seller/buyer-payments">state table</a>.</p>
        <a href="https://docs.x402.org/">x402 payment lifecycle</a>
      </GuideSection>,
    },
    {
      slug: "openapi", title: "Convert one OpenAPI operation to a paid MCP tool",
      summary: "Review a typed request, configure credentials and control when a selected operation becomes public.",
      content: <GuideSection id="choose" title="Check the contract before publishing">
        <p>Open the <a href="/tools/openapi-to-x402">converter</a> and select the example stock lookup. Its required path parameter becomes a string input named <code>sku</code>. Inspect the generated mapping.</p>
        <pre className="overflow-auto">{JSON.stringify({ input:"sku", in:"path", name:"sku" },null,2)}</pre>
        <p>Replace the example host with an HTTPS server you control. Use JSON or YAML, inline typed fields or local components. External references, YAML aliases and arbitrary patterns are unsupported. Keep tokens out of the document.</p>
        <p>In the Dashboard, import the selected operation and set the upstream credential separately. Test against a disposable record before publishing. Review its public schema and compare MCP tool inputs with the HTTP metadata.</p>
        <a href="https://spec.openapis.org/oas/v3.1.0">OpenAPI 3.1 specification</a>
      </GuideSection>,
    },
    {
      slug: "costs", title: "Estimate a sustainable price per API call",
      summary: "Model failed calls and fixed costs separately from gross seller volume.",
      content: <GuideSection id="inputs" title="Start with a month of attempts">
        <p>Open the <a href="/tools/x402-pricing-calculator">calculator</a>. With 1,000 attempts, 2% failures and a hypothetical $0.02 price, 980 deliveries produce $19.60 in gross volume under a delivery-only model.</p>
        <p>Enter upstream and inference charges for each success. Include wasted work on failures and estimated refund costs. Allocate monthly support and monitoring to the platform. A zero platform fee and subscription produce zero platform revenue, even when the seller has positive contribution.</p>
        <p>The testnet gateway settles before calling the upstream. A failed call can therefore need manual remediation. Run a second scenario for higher failures and compare the break-even price. Check current allowances before estimating facilitator costs.</p>
        <a href="https://docs.cdp.coinbase.com/x402/seller/facilitator">Facilitator pricing and schemes</a>
      </GuideSection>,
    },
    {
      slug: "discovery", title: "Prepare x402 Bazaar discovery metadata",
      summary: "Validate a service description and input examples for HTTP and MCP without submitting a listing.",
      content: <GuideSection id="review" title="Review each transport separately">
        <p>After saving a draft, authenticate to the seller API and read the following resource. Replace the ID with the operation UUID. The request uses the same workspace key as your <a href="/docs/seller/api">CI setup</a>.</p>
        <pre className="overflow-auto">GET /api/seller/v1/operations/&#123;id&#125;/discovery</pre>
        <p>Inspect the HTTP JSON body and MCP tool example. A valid declaration passes schema and format checks. The example must contain only public values. Keep credentials, recovery URLs and private response examples out of discovery data.</p>
        <p>Publication makes the tool available in the PayGate402 directory. External catalog submission needs separate authorization and confirmation from the catalog. Testnet support varies.</p>
        <a href="https://docs.x402.org/extensions/bazaar">Official Bazaar discovery extension</a>
      </GuideSection>,
    },
    {
      slug: "testnet-demo",
      title: "Try the Base Sepolia Demo over HTTP and MCP",
      summary: "Inspect a live quote, make a sample payment with test USDC, and recover the result and receipt.",
      seoDescription: "Try the same public x402 operation over HTTP and MCP using Base Sepolia test USDC. Inspect the price before payment and recover the receipt.",
      content: <TestnetDemoGuide />,
    },
    {
      slug: "api",
      title: "Automate API setup",
      summary: "Create, test, publish, and manage paid operations from CI or your own scripts.",
      seoDescription: "Use the PayGate402 seller API to import an OpenAPI operation, set a per-call USDC price, test it, and publish it over x402 HTTP and MCP.",
      content: <SellerApiGuide />,
    },
    {
      slug: "buyer-payments",
      title: "Test x402 HTTP and MCP Payments on Base Sepolia",
      summary: "Inspect an operation, pay over HTTP or MCP, and retrieve results and receipts.",
      seoDescription: "Call a PayGate402 endpoint with an x402 HTTP client or payment-aware MCP client. Check the test USDC price and recover your result and receipt.",
      content: <BuyerPaymentsGuide />,
    },
    {
      slug: "dashboard",
      title: "Publish Your First x402 API from the Dashboard",
      summary: "Connect an HTTPS API, run a sandbox call, and publish paid HTTP and MCP links.",
      content: <DashboardGuide />,
    },
    {
      slug: "api-monetization",
      title: "API Monetization Models and When to Charge Per Call",
      summary: "Compare pay-per-call access, prepaid credits, subscriptions, and metered invoicing.",
      content: <MonetizationGuide />,
    },
  ],
};
