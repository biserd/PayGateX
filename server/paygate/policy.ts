import { getNetworkConfig } from "../services/network-config";
import type { PaymentRequirements } from "@x402/core/types";
import { Problem } from "./upstream";

export type Policy = {
  environment: "sandbox" | "testnet" | "mainnet-simulation" | "mainnet";
  suspended: boolean;
  maxAtomic: bigint;
  maxDaily: number;
  dailyAtomic: bigint;
  approved?: { seller: string; operation: string; payTo: string; expiresAt: number };
  enabled?: boolean;
};
type Context = {
  seller: string; operation: string; terms: PaymentRequirements;
  screening?: "blocked" | "uncertain" | "clear" | "unavailable";
  verified?: boolean;
};
export function paymentPolicy(simulated = false): Policy {
  const amount = (key: string, fallback: string) => {
    const value = process.env[key] ?? fallback;
    if (!/^[1-9]\d{0,17}$/.test(value)) throw new Error("Invalid " + key);
    return BigInt(value);
  };
  const maxDaily = Number(amount("PAYGATE_DAILY_CALLS", "10000"));
  if (maxDaily > 100000) throw new Error("Invalid daily count");
  return {
    environment: simulated ? "sandbox" : "testnet",
    suspended: process.env.PAYGATE_SUSPENDED === "1",
    maxAtomic: amount("PAYGATE_MAX_ATOMIC", "999999999999999"),
    maxDaily, dailyAtomic: amount("PAYGATE_DAILY_ATOMIC", "999999999999999999"),
  };
}

export function decision(policy: Policy, ctx: Context) {
  const pilot = policy.environment.startsWith("mainnet");
  const chain = getNetworkConfig(pilot ? "base" : "base-sepolia");
  if (policy.suspended || ctx.screening === "unavailable") return "unavailable";
  if (ctx.terms.network !== "eip155:" + chain.chainId || ctx.terms.scheme !== "exact"
    || ctx.terms.asset.toLowerCase() !== chain.usdcAddress.toLowerCase()
    || !/^[1-9]\d{0,17}$/.test(ctx.terms.amount) || BigInt(ctx.terms.amount) > policy.maxAtomic
    || ctx.screening === "blocked") return "deny";
  if (ctx.screening === "uncertain") return "review";
  if (pilot) {
    const approval = policy.approved;
    if (!policy.enabled || !approval || approval.expiresAt <= Date.now()
      || approval.seller !== ctx.seller || approval.operation !== ctx.operation
      || approval.payTo.toLowerCase() !== ctx.terms.payTo.toLowerCase()) return "deny";
    if (!ctx.verified || ctx.screening !== "clear") return "review";
    // A separate release with approved infrastructure is required for live funds.
    if (policy.environment === "mainnet") return "unavailable";
  }
  return "allow";
}

export function enforce(policy: Policy, ctx: Context) {
  const result = decision(policy, ctx);
  if (result !== "allow") throw new Problem(result === "unavailable" ? 503 : 403,
    result === "review" ? "Manual review required" : "New payments are unavailable for this operation");
}

// Local outage protection only. Durable purchase and exposure controls live in SQL.
export class Breaker {
  private failures = 0;
  private retryAt = 0;
  check() {
    if (Date.now() < this.retryAt) throw new Problem(503, "Facilitator temporarily unavailable");
  }
  failure() {
    if (++this.failures >= 3) this.retryAt = Date.now() + 30_000;
  }
  reset() { this.failures = this.retryAt = 0; }
}
