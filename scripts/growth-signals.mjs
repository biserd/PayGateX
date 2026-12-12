// Operator-invoked review. Fetch public documentation only. No provider credits or publishing.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";


const sources = [
  "https://docs.x402.org/extensions/bazaar",
  "https://docs.cdp.coinbase.com/x402/seller/facilitator",
  "https://developers.cloudflare.com/monetization-gateway/x402/",
  "https://docs.payai.network/",
  "https://x402.new/",
  "https://www.x402scan.com/",
  "https://pay.sh/",
  "https://xpay.sh/",
  "https://github.com/x402-foundation/x402/releases",
];
const directory = join("dist", "private-research");
const file = join(directory,"signals.json");
const cached = await readFile(file,"utf8").then(JSON.parse).catch(e => {
  if (e.code === "ENOENT") return {};
  throw e;
});
const limit = Number(process.env.PAYGATE_RESEARCH_PAGES ?? 3);
if (!Number.isInteger(limit) || limit < 0 || limit > sources.length) throw Error("Invalid page budget");
const retry = process.argv.includes("--retry-unavailable");
const pending = sources.filter(url => retry ? cached[url]?.unavailable : Date.now() - (cached[url]?.checked ?? 0) > 7 * 86400000)
  .sort((a,b) => (cached[a]?.checked ?? 0) - (cached[b]?.checked ?? 0));
for (const url of pending.slice(0,limit)) {
  const previous = cached[url] ?? {};
  const checked = Date.now();
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000),
      headers: previous.etag ? { "If-None-Match": previous.etag } : {} });
    if (response.status === 304) {
      cached[url] = { ...previous, checked, unavailable: false };
      continue;
    }
    if (!response.ok) throw Error(String(response.status));
    let html = "";
    for await (const chunk of response.body) {
      html += Buffer.from(chunk).toString("utf8");
      if (html.length > 1500000) throw Error("page exceeds budget");
    }
    const normalized = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ");
    const hash = createHash("sha256").update(normalized).digest("hex");
    cached[url] = { checked, hash, etag: response.headers.get("etag") };
    if (hash !== previous.hash) console.log(previous.hash ? "Review changed page" : "Baseline", url);
  } catch {
    cached[url] = { ...previous, checked, unavailable: true };
    console.warn("Unavailable",url);
  }
}
if (limit) {
  await mkdir(directory, {recursive:true});
  await writeFile(file, JSON.stringify(cached,null,2));
}
console.log("Firecrawl requests 0. DataForSEO requests 0. No publication.");
