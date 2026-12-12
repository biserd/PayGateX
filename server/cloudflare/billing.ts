import Stripe from "stripe";
import type { D1Sql } from "./d1";
import { z } from "zod";

// Sandbox projection only. Bind a test customer and subscription to a workspace
// out of band. Never trust a tenant ID or plan name in event metadata.
export async function billingEvent(db: D1Sql, raw: Buffer, signature: string, secret: string, prices: string[]) {
  const stripe = new Stripe("sk_test_signature_verification_only");
  const event = stripe.webhooks.constructEvent(raw, signature, secret, 300);
  if (event.livemode !== false) throw new Error("Sandbox only");
  if (!["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted"].includes(event.type)) return;
  const sub = z.object({
    id: z.string(), customer: z.string(), status: z.string(),
    items: z.object({data:z.array(z.object({price:z.object({id:z.string()})})).length(1)}),
    latest_invoice: z.string().nullable().optional(),
  }).parse(event.data.object);
  const price = sub.items.data[0].price.id;
  const status = event.type === "customer.subscription.deleted" ? "canceled" : sub.status;
  await db.batch([
    { sql: `UPDATE paygate_test_billing SET price=$1,status=$2,invoice=$3,changed_at=$4,
        grace_until=CASE WHEN $2='past_due' AND status IN ('active','past_due')
          THEN coalesce(grace_until,$4+259200) ELSE NULL END
        WHERE subscription=$5 AND customer=$6 AND (changed_at<$4 OR (changed_at=$4 AND $2='canceled'))
        AND NOT EXISTS (SELECT 1 FROM paygate_test_events WHERE id=$7)`,
      params: [prices.includes(price) ? price : null,status,sub.latest_invoice ?? null,event.created,sub.id,sub.customer,event.id] },
    { sql: "INSERT OR IGNORE INTO paygate_test_events(id) VALUES($1)", params: [event.id] },
  ]);
}

export async function entitlement(db: D1Sql, workspace: string) {
  const {rows} = await db.query<{price:string}>(`SELECT price FROM paygate_test_billing WHERE workspace=$1
    AND price IS NOT NULL AND (status='active' OR (status='past_due' AND grace_until>unixepoch()))`, [workspace]);
  return rows[0]?.price ?? "sandbox";
}
