import { defaults, economics } from "@shared/economics";
import { money } from "@shared/paygate";

export const calculatorPath = "/tools/x402-pricing-calculator";
const key = "paygate.price.v1";
const lifetime = 20 * 60 * 1000;

// A sign-in email can open a different tab. Only carry a validated price,
// never an endpoint, credentials, wallet, spec, or the seller's cost model.
export function rememberPrice(price: string) {
  try {
    localStorage.setItem(key, JSON.stringify({ price: money.parse(price), until: Date.now() + lifetime }));
    return true;
  } catch { return false; }
}
export function pendingPrice(): string | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && Number.isFinite(saved.until) && saved.until > Date.now() && saved.until <= Date.now() + lifetime)
      return money.parse(saved.price);
    localStorage.removeItem(key);
  } catch { /* Storage is optional. */ }
}
export function forgetPrice(price: string) {
  try { if (pendingPrice() === price) localStorage.removeItem(key); } catch { /* optional */ }
}

const fields = Object.keys(defaults) as (keyof typeof defaults)[];
export function estimateUrl(values: typeof defaults) {
  return location.origin + calculatorPath + "#estimate-v1=" + fields.map(field=>values[field]).join(",");
}

// Read once before analytics, then discard the fragment. Never populate a draft from a link.
export function takeEstimate() {
  if (location.pathname !== calculatorPath || !location.hash.startsWith("#estimate-v1=")) return;
  const values = location.hash.split("=").slice(1).join("=").split(",");
  history.replaceState(history.state, "", location.pathname + location.search);
  if (values.length !== fields.length) return null;
  const result = { ...defaults };
  fields.forEach((field, i) => { result[field] = values[i]; });
  try { economics(result); return result; } catch { return null; }
}
export const sharedEstimate = typeof window === "undefined" ? undefined : takeEstimate();
