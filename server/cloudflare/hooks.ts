import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { D1Sql } from "./d1";
import { credentials, Problem, type Upstream } from "../paygate/upstream";

export function signature(secret: string, timestamp: string, body: string) {
  return createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
}
export function validWebhook(secret: string, timestamp: string, body: string, mac: string) {
  if (!/^\d{10}$/.test(timestamp) || Math.abs(Date.now()/1000 - Number(timestamp)) > 300 || !/^[a-f0-9]{64}$/.test(mac)) return false;
  return timingSafeEqual(Buffer.from(signature(secret, timestamp, body)), Buffer.from(mac));
}

export function hookService(db: D1Sql, upstream: Upstream, key: Buffer) {
  const vault = credentials(key);
  return {
    async configure(operation: string, raw: unknown) {
      const { destination } = z.object({ destination: z.string().max(2048).nullable() }).strict().parse(raw);
      if (destination === null) {
        await db.query("DELETE FROM paygate_hooks WHERE operation_id=$1", [operation]);
        return { disabled: true };
      }
      await upstream.validateHook(destination);
      const secret = randomBytes(32).toString("hex");
      const cipher = vault.encrypt({ type: "bearer", value: secret }, "hook/" + operation);
      await db.query(`INSERT OR REPLACE INTO paygate_hooks(operation_id,destination,secret_cipher,version)
        VALUES($1,$2,$3,$4)`, [operation, destination, cipher, randomUUID()]);
      return { secret };
    },
    async history(operation: string) {
      return (await db.query(`SELECT e.kind,e.id,e.occurred_at,q.attempts,q.status FROM paygate_events e
        JOIN paygate_outbox q ON e.id=q.event_id WHERE operation_id=$1 ORDER BY e.occurred_at DESC LIMIT 30`, [operation])).rows;
    },
    async dispatch() {
      const lease = randomUUID();
      const [job] = (await db.query<{event_id:string;attempts:number;hook_version:string}>(`UPDATE paygate_outbox
        SET lease=$1,next_at=unixepoch()+60,attempts=attempts+1 WHERE event_id=(
        SELECT event_id FROM paygate_outbox WHERE next_at <= unixepoch() ORDER BY next_at LIMIT 1)
        RETURNING event_id,attempts,hook_version`, [lease])).rows;
      if (!job) return;
      const [event] = (await db.query<{operation_id:string;destination:string;secret_cipher:string;kind:string;purchase_id:string|null}>(`
        SELECT e.operation_id,e.kind,e.purchase_id,h.destination,h.secret_cipher FROM paygate_events e
        JOIN paygate_hooks h ON h.operation_id=e.operation_id AND h.version=$2 WHERE e.id=$1`, [job.event_id,job.hook_version])).rows;
      let status = "cancelled";
      if (event) {
        try {
          const secret = vault.decrypt(event.secret_cipher, "hook/" + event.operation_id);
          if (secret.type === "none") throw new Problem(500, "Missing signing key");
          const time = String(Math.floor(Date.now()/1000));
          const body = JSON.stringify({ id: job.event_id, event: event.kind, operationId: event.operation_id,
            purchaseId: event.purchase_id, environment: "testnet" });
          const code = await upstream.deliver(event.destination, body, time, signature(secret.value, time, body));
          status = code >= 200 && code < 300 ? "sent" : "retry";
        } catch { status = "retry"; }
      }
      if (status === "retry" && job.attempts >= 5) status = "dead";
      await db.query(`UPDATE paygate_outbox SET status=$1,lease=NULL,
        next_at=CASE WHEN $1='retry' THEN unixepoch()+$2 ELSE NULL END WHERE event_id=$3 AND lease=$4`,
        [status, 30 * 2 ** (job.attempts-1), job.event_id, lease]);
    },
  };
}
