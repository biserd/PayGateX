import { catalogList, type Listing } from "../../shared/directory";
import type { PaymentRequirements, ResourceInfo, SettleResponse } from "@x402/core/types";
import type { Activity, OperationInput, OperationStatus, PurchaseState } from "@shared/paygate";
import type { Policy } from "./policy";
import type { Input } from "./upstream";

export interface Sql {
  query<T>(sql: string, args?: any[]): Promise<{ rows: T[] }>;
}
export const sqliteNow = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
export type Operation = {
  id: string; org_id: string; config: OperationInput; auth_cipher: string | null;
  status: OperationStatus; revision: number; tested_revision: number | null;
};
export type Authorization = { from: string; to: string; value: string; validAfter: string; validBefore: string; nonce: string };
export type Purchase = {
  id: string; operation_id: string; operation_revision: number; recovery_hash: string; snapshot: OperationInput; auth_cipher: string | null; input: Input;
  resource: ResourceInfo; requirement: PaymentRequirements; state: PurchaseState;
  authorization_key: string | null; evm_authorization: Authorization | null;
  settlement: SettleResponse | null; result: unknown; upstream_status: number | null;
  expires_at: Date; created_at: Date; updated_at: Date; version: number;
};

export class PaygateStore {
  private readonly now: string;
  constructor(private readonly db: Sql, private readonly dialect: "postgres" | "sqlite" = "postgres") {
    this.now = dialect === "sqlite" ? sqliteNow : "now()";
  }
  private async one<T>(sql: string, ...params: any[]) {
    return (await this.db.query<T>(sql, params)).rows[0] as T | undefined;
  }
  directory() {
    return this.db.query<Listing>(this.dialect === "sqlite" ? catalogList :
      `SELECT id, revision, config->>'name' AS name, config->>'description' AS description,
        config->>'price' AS price, config->>'category' AS category, updated_at AS updated,
        NULL AS checked, NULL AS outcome, NULL AS latency FROM paygate_operations
        WHERE status='published' AND tested_revision=revision ORDER BY updated_at DESC LIMIT 100`);
  }
  async list(org: string) {
    return (await this.db.query<Operation>(
      "SELECT * FROM paygate_operations WHERE org_id = $1 ORDER BY created_at DESC", [org],
    )).rows;
  }
  operation(id: string) {
    return this.one<Operation>("SELECT * FROM paygate_operations WHERE id = $1", id);
  }
  create(id: string, org: string, config: OperationInput, auth: string | null) {
    return this.one<Operation>(`INSERT INTO paygate_operations (id, org_id, config, auth_cipher)
      VALUES ($1, $2, $3, $4) RETURNING *`, id, org, config, auth);
  }
  configure(op: Operation, config: OperationInput, auth: string | null) {
    return this.one<Operation>(`UPDATE paygate_operations SET config = $4, auth_cipher = $5,
      revision = revision + 1, status = 'draft', tested_revision = NULL, updated_at = ${this.now}
      WHERE id = $1 AND org_id = $2 AND revision = $3 RETURNING *`, op.id, op.org_id, op.revision, config, auth);
  }
  tested(op: Operation) {
    return this.one<Operation>(`UPDATE paygate_operations SET tested_revision = revision, updated_at = ${this.now}
      WHERE id = $1 AND org_id = $2 AND revision = $3 RETURNING *`, op.id, op.org_id, op.revision);
  }
  status(op: Operation, status: "published" | "paused") {
    return this.one<Operation>(`UPDATE paygate_operations SET status = $4, revision = revision + 1,
      tested_revision = CASE WHEN tested_revision = revision THEN revision + 1 ELSE NULL END, updated_at = ${this.now}
      WHERE id = $1 AND org_id = $2 AND revision = $3 AND ($4 <> 'published' OR tested_revision = revision)
      RETURNING *`, op.id, op.org_id, op.revision, status);
  }
  price(op: Operation, price: string) {
    const config = this.dialect === "sqlite" ? "json_set(config, '$.price', $4)" : "jsonb_set(config, '{price}', to_jsonb($4::text))";
    return this.one<Operation>(`UPDATE paygate_operations SET config = ${config},
      revision = revision + 1, tested_revision = CASE WHEN tested_revision = revision THEN revision + 1 ELSE NULL END,
      updated_at = ${this.now} WHERE id = $1 AND org_id = $2 AND revision = $3 RETURNING *`, op.id, op.org_id, op.revision, price);
  }
  quote(op: Operation, id: string, hash: string, input: Input, resource: ResourceInfo, requirement: PaymentRequirements) {
    return this.one<Purchase>(`INSERT INTO paygate_purchases
      (id, operation_id, operation_revision, recovery_hash, snapshot, auth_cipher, input, resource, requirement)
      SELECT $3, id, revision, $4, config, auth_cipher, $5, $6, $7 FROM paygate_operations
      WHERE id = $1 AND revision = $2 AND status = 'published' RETURNING *`,
      op.id, op.revision, id, hash, input, resource, requirement);
  }
  purchase(id: string) {
    return this.one<Purchase>("SELECT * FROM paygate_purchases WHERE id = $1", id);
  }
  authorizationExists(key: string) {
    return this.one<{ id: string }>("SELECT id FROM paygate_purchases WHERE authorization_key = $1", key);
  }
  async claim(p: Purchase, op: Operation, key: string, auth: Authorization, policy: Policy) {
    try {
      const update = this.dialect === "sqlite" ? "UPDATE OR IGNORE" : "UPDATE";
      // D1 serializes writes. Reserve exposure in the same statement as nonce ownership.
      const budget = this.dialect === "sqlite" ? `AND (
        SELECT count(*) < $5 AND coalesce(sum(CAST(q.requirement->>'amount' AS INTEGER)),0)
          <= CAST($6 AS INTEGER) - CAST(paygate_purchases.requirement->>'amount' AS INTEGER)
        FROM paygate_purchases q WHERE q.authorization_key IS NOT NULL
          AND q.created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-24 hours','-5 minutes')
      )` : "";
      return await this.one<Purchase>(`${update} paygate_purchases SET state = 'settling', authorization_key = $2,
        evm_authorization = $3, updated_at = ${this.now}, version = version + 1
        WHERE id = $1 AND state = 'quoted' AND expires_at > ${this.now}
          AND EXISTS (SELECT 1 FROM paygate_operations o WHERE o.id = paygate_purchases.operation_id
            AND o.status = 'published' AND o.revision = $4 AND o.revision = paygate_purchases.operation_revision)
        ${budget} RETURNING *`,
        p.id, key, auth, op.revision, ...(budget ? [policy.maxDaily, policy.dailyAtomic.toString()] : []));
    } catch (err) {
      if ((err as { code?: string }).code === "23505") return undefined;
      throw err;
    }
  }
  async stale(p: Purchase) {
    if (p.state !== "settling" && p.state !== "fulfilling") return p;
    const next = p.state === "settling" ? "payment_unknown" : "upstream_unknown";
    const deadline = this.dialect === "sqlite" ? "strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 seconds')" : "now() - interval '90 seconds'";
    return await this.one<Purchase>(`UPDATE paygate_purchases SET state = $3, updated_at = ${this.now}, version = version + 1
      WHERE id = $1 AND state = $2 AND version = $4 AND updated_at < ${deadline} RETURNING *`,
      p.id, p.state, next, p.version)
      ?? (await this.purchase(p.id))!;
  }
  transition(p: Purchase, next: PurchaseState, details: {
    settlement?: SettleResponse; result?: unknown; status?: number;
  } = {}) {
    const cast = this.dialect === "sqlite" ? "" : "::jsonb";
    return this.one<Purchase>(`UPDATE paygate_purchases SET state = $3, updated_at = ${this.now}, version = version + 1,
      auth_cipher = CASE WHEN $3 IN ('succeeded','failed') THEN NULL ELSE auth_cipher END,
      settlement = COALESCE($4${cast}, settlement), result = COALESCE($5${cast}, result),
      upstream_status = COALESCE($6, upstream_status)
      WHERE id = $1 AND state = $2 AND version = $7 RETURNING *`,
      p.id, p.state, next, details.settlement ? {
        success: details.settlement.success, transaction: details.settlement.transaction,
        network: details.settlement.network, payer: details.settlement.payer,
      } : null,
      details.result === undefined ? null : JSON.stringify(details.result), details.status ?? null, p.version);
  }
  async activity(op: Operation): Promise<Activity> {
    const sqlite = this.dialect === "sqlite";
    const exactSum = sqlite
      // Sum whole USDC and atomic-unit remainders separately to keep the SQLite
      // aggregate within int64 and transport both totals as decimal strings.
      ? `CAST(coalesce(sum(CAST(requirement->>'amount' AS INTEGER) / 1000000) FILTER (WHERE settlement IS NOT NULL), 0) AS TEXT) AS "wholeUsdc",
         CAST(coalesce(sum(CAST(requirement->>'amount' AS INTEGER) % 1000000) FILTER (WHERE settlement IS NOT NULL), 0) AS TEXT) AS "revenueAtomic"`
      : `coalesce(sum((requirement->>'amount')::numeric) FILTER (WHERE settlement IS NOT NULL), 0)::text AS "revenueAtomic"`;
    const int = sqlite ? "" : "::int";
    const totals = await this.one<Omit<Activity, "recent"> & { wholeUsdc?: string }>(`SELECT
      count(*)${int} AS calls,
      (count(*) FILTER (WHERE settlement IS NOT NULL))${int} AS settled,
      (count(*) FILTER (WHERE state = 'succeeded'))${int} AS delivered,
      (count(*) FILTER (WHERE state IN ('payment_unknown','upstream_unknown','retryable','settling','paid','fulfilling')))${int} AS unresolved,
      (count(*) FILTER (WHERE state IN ('failed','upstream_unknown','payment_unknown')))${int} AS failures,
      ${exactSum}
      FROM paygate_purchases WHERE operation_id = $1 AND state <> 'quoted'`, op.id);
    const recent = (await this.db.query<Activity["recent"][number]>(`SELECT id, state, created_at AS "createdAt",
      CASE WHEN settlement IS NULL THEN NULL ELSE requirement->>'amount' END AS amount,
      upstream_status AS "upstreamStatus"
      FROM paygate_purchases WHERE operation_id = $1 AND state <> 'quoted'
      ORDER BY created_at DESC LIMIT 30`, [op.id])).rows;
    const { calls, settled, delivered, unresolved, failures, revenueAtomic, wholeUsdc } = totals!;
    return { calls, settled, delivered, unresolved, failures, recent, revenueAtomic: wholeUsdc === undefined ? revenueAtomic
      : (BigInt(wholeUsdc) * 1_000_000n + BigInt(revenueAtomic)).toString() };
  }
}
