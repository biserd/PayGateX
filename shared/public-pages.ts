export const siteOrigin = "https://paygate402.com";

export const indexablePages = new Set([
  "/", "/directory", "/about", "/faq", "/contact", "/privacy", "/terms",
  "/tools/x402-validator", "/tools/x402-payment-simulator", "/tools/openapi-to-x402", "/tools/x402-pricing-calculator",
  /* Testnet integration guides */
  "/docs/seller/inspect", "/docs/seller/recovery", "/docs/seller/openapi",
  "/docs/seller/costs", "/docs/seller/discovery",
  "/docs", "/docs/seller/api", "/docs/seller/buyer-payments",
  "/docs/seller/dashboard", "/docs/seller/api-monetization", "/docs/seller/testnet-demo",
]);

export const appPages = new Set([
  "/auth", "/dashboard", "/legacy-dashboard", "/admin", "/endpoints",
  "/analytics", "/compliance", "/escrow", "/audit", "/webhooks", "/api-keys",
  "/settings", "/wallet-test",
]);

export function isServicePath(pathname: string) {
  return /^\/(?:api|mcp|x402|healthz)(?:\/|$)/.test(pathname);
}

export function prerenderedAsset(pathname: string) {
  return pathname === "/" ? "/__pages/home.html" : `/__pages${pathname}.html`;
}
