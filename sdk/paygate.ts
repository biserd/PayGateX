import { readFile } from "node:fs/promises";
import { Seller, manifest, changedFields } from "./seller";
import { operationInput } from "../shared/paygate";
import { publicDemo, publicDemoSchema } from "../shared/public-demo";
import { validateInput } from "../server/paygate/upstream";

async function run() {
  const [command, environment, file, ...flags] = process.argv.slice(2);
  if (environment !== "testnet") throw new Error("Specify testnet explicitly.");
  if (command === "init") {
    console.log(JSON.stringify({ environment, payoutEnv: "PAYGATE_PAYOUT", input: publicDemo.input,
      config: { name: "my_forecast", description: publicDemo.description, method: "GET",
        url: "https://paygate402.com" + publicDemo.upstreamPath, price: publicDemo.price, inputSchema: publicDemoSchema,
        mappings: ["city","days"].map(input => ({ input, name: input, in: "query" })) } }, null, 2));
    return;
  }
  if (!file) throw new Error("Provide a JSON manifest.");
  const spec = manifest.parse(JSON.parse(await readFile(file, "utf8")));
  const endpoint = new URL(spec.config.url);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.port) {
    throw new Error("Use a public HTTPS upstream without credentials, query, port or fragment.");
  }
  const payTo = process.env[spec.payoutEnv];
  const config = operationInput.parse({ ...spec.config, payTo: command === "validate" ? "0x" + "1".repeat(40) : payTo });
  validateInput(config, spec.input);
  if (command === "validate") return console.log("Valid testnet schema and sample. Server checks DNS on save.");
  if (spec.approval) throw new Error("This manifest is restricted to local fixtures.");
  const client = new Seller(environment, process.env.PAYGATE_API_KEY ?? "");
  const current = spec.id ? await client.get(spec.id) : (await client.list()).find(item => item.name === config.name);
  const fields = current ? changedFields(current, config) : [];
  const status = (op: typeof current) => ({ id: op?.id, revision: op?.revision, state: op?.status, tested: op?.tested });
  if (command === "plan" || command === "status") {
    console.log({ ...status(current), action: !current ? "create" : fields.length ? "update" : "unchanged", fields,
      revisionDrift: current && spec.revision !== current.revision });
    return;
  }
  if (!flags.includes("--approve")) throw new Error("Review plan first. Changes require --approve.");
  if (current && (spec.id !== current.id || spec.revision !== current.revision)) throw new Error("Pin the current ID and revision from plan.");
  if (command === "apply" || command === "rollback") {
    if (!current && command === "rollback") throw new Error("Rollback requires an existing operation.");
    if (fields.includes("payTo")) throw new Error("Confirm payout changes in the Dashboard.");
    if (current && !fields.length && !flags.includes("--rotate")) return console.log(status(current));
    const token = spec.bearerEnv ? process.env[spec.bearerEnv] : undefined;
    if (spec.bearerEnv && !token) throw new Error("Missing upstream token.");
    return console.log(status(await client.draft(config, token, current)));
  }
  if (!current) throw new Error("Create a draft first.");
  if (command === "pause") return console.log(status(await client.pause(current.id, current.revision)));
  if (fields.length) throw new Error("Configuration drift detected. Review plan.");
  if (command === "sandbox") {
    if (config.method !== "GET" && !flags.includes("--allow-write")) throw new Error("Real upstream write requires --allow-write.");
    const result = await client.test(current.id, current.revision, spec.input);
    console.log({ ok: result.ok, status: result.upstreamStatus });
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (command === "publish") return console.log(status(await client.publish(current.id, current.revision)));
  throw new Error("Unknown command.");
}
run().catch(error => {
  console.error(error.name === "ZodError" || error instanceof SyntaxError || error instanceof TypeError
    ? "Invalid configuration or connection failure. Check status before retrying." : error.message);
  process.exitCode = 1;
});
