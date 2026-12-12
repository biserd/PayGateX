import { operationInput, type OperationInput, type SellerOperation, type Activity } from "../shared/paygate";
import { expandLocal } from "../shared/operation-preview";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

const reference = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/);
export const manifest = z.object({
  environment: z.literal("testnet"), id: z.string().uuid().optional(),
  approval: z.literal("fixture-only").optional(), revision: z.number().int().positive().optional(),
  config: operationInput.omit({payTo:true}),
  input: z.record(z.string(), z.unknown()), payoutEnv: reference, bearerEnv: reference.optional(),
}).strict();
export type Manifest = z.infer<typeof manifest>;
const base = "https://paygate402.com/api/seller/v1/operations";
export class Seller {
  #key: string;
  constructor(environment: "testnet", key: string) {
    if (environment !== "testnet" || !/^pk_live_[a-f0-9]{64}$/.test(key)) throw new Error("Set a valid testnet seller key");
    this.#key = key;
  }
  private async request<T>(method: string, suffix = "", body?: unknown): Promise<T> {
    const response = await fetch(base + suffix, {
      method, redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { Authorization: "Bearer " + this.#key, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error("Seller API returned " + response.status + ". Check status before retrying.");
    return response.json() as Promise<T>;
  }
  private path(id: string) { return "/" + z.string().uuid().parse(id); }
  list() { return this.request<SellerOperation[]>("GET"); }
  get(id: string) { return this.request<SellerOperation>("GET", this.path(id)); }
  activity(id: string) { return this.request<Activity>("GET", this.path(id) + "/activity"); }
  discovery(id: string) { return this.request("GET", this.path(id) + "/discovery"); }
  import(document: object, path: string, method: string) {
    return this.request<Omit<OperationInput,"price"|"payTo">>("POST", "/import", { document: expandLocal(document), path, method });
  }
  draft(config: OperationInput, token?: string, existing?: { id: string; revision: number }, confirmPayTo?: string) {
    return this.request<SellerOperation>(existing ? "PUT" : "POST", existing ? this.path(existing.id) : "",
      { config: operationInput.parse(config), revision: existing?.revision, confirmPayTo,
        auth: token ? { type: "bearer", value: token } : undefined });
  }
  price(id: string, revision: number, price: string) {
    return this.request<SellerOperation>("PATCH", this.path(id) + "/price", { revision, price });
  }
  test(id: string, revision: number, input: object) {
    return this.request<{ok:boolean;upstreamStatus:number}>("POST", this.path(id) + "/test", { revision, input });
  }
  publish(id: string, revision: number) { return this.request<SellerOperation>("POST", this.path(id) + "/publish", { revision }); }
  pause(id: string, revision: number) { return this.request<SellerOperation>("POST", this.path(id) + "/pause", { revision }); }
}
export function changedFields(current: SellerOperation, desired: OperationInput) {
  const fields = operationInput.keyof().options;
  return fields.filter(field => !isDeepStrictEqual(current[field], desired[field]));
}
