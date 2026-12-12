import { publicDemo } from "./public-demo";

export const catalogQuery = `SELECT o.id, o.revision, o.config->>'name' AS name,
  o.config->>'description' AS description, o.config->>'price' AS price,
  o.config->>'category' AS category, o.updated_at AS updated,
  h.checked_at AS checked, h.outcome, h.latency_ms AS latency
  FROM paygate_operations o LEFT JOIN paygate_health h ON o.id=h.operation_id AND h.revision=o.revision
  WHERE o.status='published' AND o.tested_revision=o.revision`;
export const catalogList = catalogQuery + " ORDER BY o.updated_at DESC LIMIT 100";

export type Listing = {
  id: string; name: string; description: string; price: string; category: string | null;
  updated: string; checked: string | null; outcome: string | null; latency: number | null; revision: number;
};

export function listing(row: Listing, origin: string) {
  return {
    id: row.id, name: row.name, description: row.description, price: row.price,
    network: "base-sepolia", environment: "testnet", currency: "USDC", x402Version: 2,
    isActive: true, category: row.category || (row.id === publicDemo.id ? "Weather" : "Other"),
    updated: row.updated, checked: row.checked, outcome: row.outcome, latency: row.latency,
    url: origin + "/x402/tools/" + row.id, mcp: origin + "/mcp/" + row.id,
  };
}
export type Service = ReturnType<typeof listing>;

export function selectServices(services: Service[], filter: Record<string, string>) {
  const term = filter.search?.trim().toLowerCase() || "";
  const entries = services.filter(item => {
    if (![item.name, item.description].join(" ").toLowerCase().includes(term)) return false;
    if (filter.category && item.category !== filter.category) return false;
    if (filter.network && item.network !== filter.network) return false;
    if (filter.environment && item.environment !== filter.environment) return false;
    if (filter.transport && !(filter.transport === "http" ? item.url : item.mcp)) return false;
    if (filter.max && Number(item.price) > Number(filter.max)) return false;
    return !filter.health || item.outcome === filter.health;
  });
  if (filter.order === "checked") entries.sort((a, b) => (b.checked || "").localeCompare(a.checked || ""));
  if (filter.order === "price") entries.sort((a, b) => Number(a.price) - Number(b.price));
  return entries;
}
