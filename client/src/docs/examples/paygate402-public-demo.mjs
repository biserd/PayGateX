import { readFileSync, writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { x402Client } from "@x402/core/client";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { toClientEvmSigner } from "@x402/evm";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { wrapMCPClientWithPayment } from "@x402/mcp";
import { createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const origin = "https://paygate402.com";
const id = "36fb313b-c571-4616-b551-019e8a66b7ef";
const httpUrl = origin + "/x402/tools/" + id;
const mcpUrl = origin + "/mcp/" + id;
const toolName = "sample_weather_forecast";
const args = { city: "Sofia", days: 2 };
const network = "eip155:84532";
const asset = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const payTo = "0xA34e2422B93229F4980B68D522aC50bAdc4a5C18";
const amount = "20000";
const [command = "inspect", recoveryFile] = process.argv.slice(2);

const request = (url, init) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(30000) });
const httpCall = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args) };
const mcp = () => new Client({ name: "paygate402-public-demo", version: "1.0.0" });

function recoveryAddress(value) {
  const url = new URL(value);
  const match = /^\/x402\/purchases\/([0-9a-f-]{36})\/[0-9a-f]{48}$/.exec(url.pathname);
  if (url.origin !== origin || !match || url.search || url.hash || url.username || url.password) {
    throw new Error("Unexpected purchase recovery URL.");
  }
  return { url: url.href, purchaseId: match[1] };
}

function assertTerms(terms) {
  if (terms?.scheme !== "exact" || terms.network !== network || terms.asset?.toLowerCase() !== asset ||
      terms.payTo?.toLowerCase() !== payTo.toLowerCase() || terms.amount !== amount) {
    throw new Error("Unexpected sample terms. Expected 0.02 test USDC on Base Sepolia for the demo recipient.");
  }
}

let purchase;
function saveQuote(quote) {
  if (quote?.x402Version !== 2 || quote.accepts?.length !== 1 || purchase) {
    throw new Error("Expected one x402 v2 quote.");
  }
  assertTerms(quote.accepts[0]);
  const found = recoveryAddress(quote.resource.url);
  const file = "paygate402-purchase-" + found.purchaseId + ".json";
  writeFileSync(file, JSON.stringify({ recoveryUrl: found.url }), { mode: 0o600, flag: "wx" });
  purchase = found;
  console.log("Private recovery file:", file);
}

async function recover(url) {
  const expected = recoveryAddress(url);
  const response = await request(expected.url);
  if (!response.ok) throw new Error("Recovery returned HTTP " + response.status);
  const { purchaseId, state, result, receipt } = await response.json();
  if (purchaseId !== expected.purchaseId) throw new Error("Unexpected purchase ID.");
  console.log(JSON.stringify({ purchaseId, state, result, receipt }, null, 2));
  if (state !== "succeeded" || !receipt?.success) process.exitCode = 1;
  if (state === "succeeded" && receipt?.success &&
      (receipt.network !== network || receipt.payTo?.toLowerCase() !== payTo.toLowerCase() ||
      receipt.asset?.toLowerCase() !== asset || !/^0x[0-9a-f]{64}$/i.test(receipt.transaction))) {
    throw new Error("The receipt does not match the demo payment.");
  }
}

async function inspect() {
  const response = await request(httpUrl);
  if (!response.ok) throw new Error("The HTTP metadata returned " + response.status);
  const { name, inputSchema, payment } = await response.json();
  if (name !== toolName) throw new Error("Unexpected HTTP tool name.");
  assertTerms(payment);
  console.log(JSON.stringify({ httpUrl, mcpUrl, name, inputSchema, args, payment }, null, 2));
  const client = mcp();
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { fetch: request }));
    const { tools } = await client.listTools();
    const listed = tools.find(tool => tool.name === toolName);
    assertTerms(listed?._meta?.["paygate402/price"]);
    console.log("MCP tool:", listed.name);
  } finally {
    await client.close();
  }
}

async function pay() {
  const key = process.env.BUYER_TEST_KEY;
  if (!/^0x[0-9a-f]{64}$/i.test(key ?? "")) throw new Error("Load BUYER_TEST_KEY from a dedicated test wallet.");
  const account = privateKeyToAccount(key);
  const rpc = createPublicClient({ chain: baseSepolia, transport: http() });
  const payment = new x402Client().register(network, new ExactEvmScheme(toClientEvmSigner(account, rpc)));
  if (command === "http") {
    const paidFetch = wrapFetchWithPayment(async (url, init) => {
      const response = await request(url, init);
      if (response.status === 402) {
        const header = response.headers.get("PAYMENT-REQUIRED");
        if (!header) throw new Error("The HTTP payment challenge is missing.");
        saveQuote(decodePaymentRequiredHeader(header));
      }
      return response;
    }, payment);
    const result = await paidFetch(httpUrl, httpCall);
    if (!result.ok) console.error("HTTP call returned", result.status);
    await result.body?.cancel();
    return;
  }

  const baseClient = mcp();
  const client = wrapMCPClientWithPayment(baseClient, payment, {
    onPaymentRequested({ paymentRequired }) {
      saveQuote(paymentRequired);
      return true;
    },
  });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { fetch: request }));
    await client.callTool(toolName, args);
  } finally {
    await baseClient.close();
  }
}

try {
  if (command === "inspect") {
    await inspect();
  } else if (command === "recover" && recoveryFile) {
    await recover(JSON.parse(readFileSync(recoveryFile, "utf8")).recoveryUrl);
  } else if (command === "http" || command === "mcp") {
    try {
      await pay();
    } catch {
      if (!purchase) throw new Error("No payment was authorized. Check the wallet, network access, and demo availability.");
      console.error("Call interrupted after quote. Checking the original purchase.");
    }
    if (!purchase) throw new Error("The call did not return a valid payment quote.");
    await recover(purchase.url);
  } else {
    throw new Error("Use inspect, http, mcp, or recover <file>.");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
