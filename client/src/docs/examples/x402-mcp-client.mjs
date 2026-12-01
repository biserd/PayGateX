import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { x402Client } from "@x402/core/client";
import { toClientEvmSigner } from "@x402/evm";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapMCPClientWithPayment } from "@x402/mcp";
import { createPublicClient, getAddress, http, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const { MCP_URL, TOOL_NAME, TOOL_INPUT, BUYER_TEST_KEY, PAY_TO, MAX_USDC } = process.env;
if (!MCP_URL || !TOOL_NAME || !TOOL_INPUT || !BUYER_TEST_KEY || !PAY_TO || !MAX_USDC) {
  throw new Error("Set MCP_URL, TOOL_NAME, TOOL_INPUT, BUYER_TEST_KEY, PAY_TO and MAX_USDC.");
}
const endpoint = new URL(MCP_URL);
if (endpoint.origin !== "https://paygate402.com" || !/^\/mcp\/[0-9a-f-]{36}$/.test(endpoint.pathname)
    || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
  throw new Error("Use the published MCP URL from your PayGate402 Dashboard.");
}
const network = "eip155:84532";
const usdc = getAddress("0x036CbD53842c5426634e7929541eC2318f3dCF7e");
const recipient = getAddress(PAY_TO);
if (!/^\d+(\.\d{1,6})?$/.test(MAX_USDC)) throw new Error("Set MAX_USDC with up to six decimals.");
const limit = parseUnits(MAX_USDC, 6);
if (limit <= 0n) throw new Error("Set a positive MAX_USDC.");

const account = privateKeyToAccount(BUYER_TEST_KEY);
const rpc = createPublicClient({ chain: baseSepolia, transport: http() });
const payment = new x402Client().register(network, new ExactEvmScheme(toClientEvmSigner(account, rpc)));
const baseClient = new Client({ name: "paygate402-test-buyer", version: "1.0.0" });
let recoveryUrl;
const client = wrapMCPClientWithPayment(baseClient, payment, {
  onPaymentRequested({ paymentRequired }) {
    const [quote] = paymentRequired.accepts;
    if (paymentRequired.x402Version !== 2 || paymentRequired.accepts.length !== 1 ||
        quote.scheme !== "exact" || quote.network !== network || getAddress(quote.asset) !== usdc ||
        getAddress(quote.payTo) !== recipient || !/^\d+$/.test(quote.amount) ||
        BigInt(quote.amount) <= 0n || BigInt(quote.amount) > limit) return false;
    const recovery = new URL(paymentRequired.resource.url);
    if (recovery.origin !== endpoint.origin || !recovery.pathname.startsWith("/x402/purchases/")) return false;
    recoveryUrl = recovery.href;
    return true;
  },
});

try {
  await client.connect(new StreamableHTTPClientTransport(endpoint));
  const { tools } = await client.listTools();
  const tool = tools.find(item => item.name === TOOL_NAME);
  if (!tool) throw new Error("Tool is unavailable. Check its name and publication status.");
  console.log({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema });
  await client.callTool(tool.name, JSON.parse(TOOL_INPUT));
} catch {
  if (!recoveryUrl) throw new Error("The test did not reach a verified payment quote.");
  console.warn("The call was interrupted. Checking the original purchase.");
} finally {
  await baseClient.close();
}

if (!recoveryUrl) throw new Error("No quote matched your testnet asset, recipient, and price limit.");
const recovered = await fetch(recoveryUrl, { redirect: "error" });
const { purchaseId, state, result, receipt } = await recovered.json();
console.log({ purchaseId, state, result, receipt });
if (state !== "succeeded" || !receipt?.success) {
  console.error("Review the purchase state in the payment guide before retrying.");
  process.exitCode = 1;
}
