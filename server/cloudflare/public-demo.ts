import type { Express } from "express";
import type { OperationInput } from "../../shared/paygate";
import { publicDemo, publicDemoForecast, publicDemoSchema } from "../../shared/public-demo";
import type { D1Sql } from "./d1";
import { takeRequestSlot } from "./identity";

export async function registerPublicDemo(app: Express, db: D1Sql, origin: string, payTo = publicDemo.payTo) {
  const config: OperationInput = {
    name: publicDemo.name,
    category: "Weather", description: publicDemo.description,
    method: "GET",
    url: origin + publicDemo.upstreamPath,
    inputSchema: publicDemoSchema,
    mappings: [
      { input: "city", in: "query", name: "city" },
      { input: "days", in: "query", name: "days" },
    ],
    price: publicDemo.price,
    payTo,
  };
  // The reserved identity has no valid email address. Keep the operation's
  // existing status on restart so an operator can pause new purchases.
  const workspace = "paygate402-public-demo";
  await db.batch([
    {
      sql: `INSERT INTO seller_users (id, email, username, role)
        VALUES ($1, $1, $1, 'viewer') ON CONFLICT(id) DO NOTHING`,
      params: [workspace],
    },
    {
      sql: `INSERT INTO paygate_operations (id, org_id, config, status, tested_revision)
        VALUES ($1, $2, $3, 'published', 1) ON CONFLICT(id) DO NOTHING`,
      params: [publicDemo.id, workspace, config],
    },
  ]);

  app.get(publicDemo.upstreamPath, (req, res) => {
    const result = publicDemoForecast(req.query.city, Number(req.query.days));
    return result ? res.json(result) : res.status(400).json({ error: "Choose Sofia or Lisbon and one or two days." });
  });

  const http = "/x402/tools/" + publicDemo.id;
  const mcp = "/mcp/" + publicDemo.id;
  app.post([http, mcp], async (req, res, next) => {
    const mcpCall = req.path.toLowerCase() === mcp || req.path.toLowerCase() === mcp + "/";
    if (mcpCall && req.body?.method !== "tools/call") return next();
    const suppliedPayment = mcpCall ? req.body?.params?._meta?.["x402/payment"] !== undefined
      : Boolean(req.get("PAYMENT-SIGNATURE"));
    if (suppliedPayment) return next();
    res.set("Cache-Control", "private, no-store");
    try {
      if (!await takeRequestSlot(db, "public-demo-client:" + req.ip, 8)) {
        return res.set("Retry-After", "900").status(429).json({ error: "Wait before requesting another sample quote." });
      }
      if (!await takeRequestSlot(db, "public-demo-quotes", 120, 86400)) {
        return res.set("Retry-After", "86400").status(429).json({ error: "The public sample has reached its daily quote limit." });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  });
}
