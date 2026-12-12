import { indexablePages } from "./public-pages";

export const entryCookie = "paygate_entry";
export const entryLifetime = 7 * 86400;
const campaigns = new Set(["launch", "x402-proxy", "x402-quickstart", "x402-mcp-demo"]);
const sources = new Set(["google", "bing", "github", "linkedin", "reddit", "x", "newsletter", "partner", "sdk", "marketplace", "mcp"]);
const noEntry = { landing: "unknown", source: "untagged", campaign: "none" };

export function readEntry(cookie?: string | null) {
  const raw = cookie?.split(";").map(part => part.trim()).find(part => part.startsWith(entryCookie + "="));
  if (!raw) return undefined;
  const [landing, source, campaign, extra] = raw.slice(entryCookie.length + 1).split("|");
  if (extra !== undefined || !indexablePages.has(landing) ||
    !(source === "untagged" || sources.has(source)) || !(campaign === "none" || campaigns.has(campaign))) return undefined;
  return { landing, source, campaign };
}

export function landingEntry(url: URL, cookie: string | null, referrer?: string | null) {
  const landing = url.pathname.replace(/\/+$/, "") || "/";
  if (!indexablePages.has(landing) || readEntry(cookie)) return undefined;
  let source = url.searchParams.get("utm_source") ?? "";
  if (!sources.has(source) && referrer) {
    try {
      const hostname = new URL(referrer).hostname;
      if (/(^|\.)google\.(com|co\.uk|ca|de|fr)$/.test(hostname)) source = "google";
      if (hostname === "github.com") source = "github";
      if (["24klabs.ai", "satohub.ai", "x402scan.com", "x402.new"].includes(hostname)) source = "marketplace";
      if (/(^|\.)bing\.com$/.test(hostname)) source = "bing";
    } catch { /* Only the recognized source category is recorded. */ }
  }
  const campaign = url.searchParams.get("utm_campaign") ?? "";
  return [landing, sources.has(source) ? source : "untagged", campaigns.has(campaign) ? campaign : "none"].join("|");
}

export function acquireFromCookie(cookie?: string | null) {
  return readEntry(cookie) ?? noEntry;
}
