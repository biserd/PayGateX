import { declareDiscoveryExtension, validateDiscoveryExtension, validateDiscoveryExtensionSpec } from "@x402/extensions/bazaar";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { sandboxArguments } from "../../client/src/lib/test-arguments";
import type { OperationInput } from "../../shared/paygate";
import { object, Problem, validateInput } from "./upstream";
import { network, asset } from "./payment";

export function prepareDiscovery(config: OperationInput) {
  const input = validateInput(config, sandboxArguments(config.inputSchema));
  const http = declareDiscoveryExtension({ bodyType: "json", input, inputSchema: config.inputSchema });
  // The SDK normally enriches this at request time. This is an offline POST preview.
  Object.assign(http.bazaar.info.input, { method: "POST" });
  const mcp = declareDiscoveryExtension({ toolName: config.name, description: config.description,
    inputSchema: config.inputSchema, example: input });
  const check = (extension: typeof http) => {
    const declaration = extension.bazaar;
    return validateDiscoveryExtension(declaration).valid &&
      validateDiscoveryExtensionSpec({ ...declaration }).valid;
  };
  return { http, mcp, valid: check(http) && check(mcp), submission: "unsubmitted" };
}

// Only return allowlisted public payment fields. Never reflect the response body or resource URL.
export function inspectTerms(status: number, data: unknown) {
  if (status === 402 && typeof data === "string") {
    try { data = decodePaymentRequiredHeader(data); }
    catch { throw new Problem(422, "Invalid PAYMENT-REQUIRED header"); }
  }
  if (!object(data) || data.x402Version !== 2) throw new Problem(422, "Expected x402 v2 metadata or a 402 challenge");
  const term = status === 402 && Array.isArray(data.accepts) ? data.accepts[0] : data.payment;
  if (!object(term) || term.scheme !== "exact" || typeof term.amount !== "string" || !/^[1-9]\d{0,23}$/.test(term.amount)
    || typeof term.payTo !== "string" || !/^0x[\da-f]{40}$/i.test(term.payTo) || /^0x0{40}$/i.test(term.payTo)
    || typeof term.asset !== "string" || !/^0x[\da-f]{40}$/i.test(term.asset)
    || typeof term.network !== "string" || !/^eip155:\d{1,12}$/.test(term.network)
    || !Number.isSafeInteger(term.maxTimeoutSeconds) || Number(term.maxTimeoutSeconds) < 1) {
    throw new Problem(422, "Missing or incompatible exact EVM payment terms");
  }
  const schema = data.inputSchema;
  const discovery = object(data.extensions) && data.extensions.bazaar;
  return { status, type: status === 402 ? "Payment challenge" : "Metadata only", version: 2,
    network: term.network, asset: term.asset, amountAtomic: term.amount, recipient: term.payTo,
    baseSepoliaUSDC: term.network === network && term.asset.toLowerCase() === asset.toLowerCase(),
    input: !schema ? "Absent" : object(schema) && schema.type === "object" && object(schema.properties) ? "Object" : "Check input schema",
    bazaar: discovery ? "Declared, requires review" : "Absent" };
}
