import type { Express } from "express";
import { z } from "zod";
import { hookService } from "./hooks";
import { inspectTerms } from "../paygate/discovery";
import { Problem } from "../paygate/upstream";
import { PaygateStore } from "../paygate/store";
import { registerPaygate } from "../paygate/routes";
import { paygateRuntime, type PaygateTestFixtures } from "../paygate/runtime";
import type { D1Sql } from "./d1";
import { registerIdentity, takeRequestSlot, type SignInMailer } from "./identity";
import { registerPublicDemo } from "./public-demo";
import { siteOrigin } from "../../shared/public-pages";

const contact = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().email().max(254),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(5000),
}).strict();

export async function registerCloudflareApi(app: Express, options: {
  db: D1Sql;
  origin: string;
  key: string;
  mailer: SignInMailer;
  fixtures?: PaygateTestFixtures;
  contactBridge?: string;
  demoTestPayTo?: string;
}) {
  const { db, origin, key, mailer, fixtures, contactBridge } = options;
  const runtime = await paygateRuntime(origin, key, fixtures);
  const health = () => db.query("SELECT 1 FROM seller_users LIMIT 1");
  await health();
  if (origin.startsWith("https:")) app.set("trust proxy", 1);

  app.get("/healthz", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await health();
      res.json({ ok: true, database: "d1" });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.post(["/x402/tools/:id", "/mcp/:id", "/x402/purchases/:id/:access/:action"], async (req, res, next) => {
    try {
      if (!await takeRequestSlot(db, "gateway:" + req.ip, 120, 60)) {
        return res.set("Retry-After", "60").status(429).json({ error: "Rate limit reached. Check the original purchase before retrying." });
      }
      next();
    } catch (error) { next(error); }
  });
  const identity = registerIdentity(app, db, origin, mailer);
  if (origin === siteOrigin || (fixtures && options.demoTestPayTo)) {
    await registerPublicDemo(app, db, origin, options.demoTestPayTo);
  }
  const hooks = process.env.PAYGATE_WEBHOOKS === "1" ? hookService(db, runtime.upstream, runtime.key) : undefined;
  if (hooks) {
    const tick = async () => {
      try { await hooks.dispatch(); } catch { console.warn("Webhook queue unavailable"); }
      setTimeout(tick, 15000).unref();
    };
    void tick();
  }
  registerPaygate(app, {
    hooks,
    ...runtime, store: new PaygateStore(db, "sqlite"), identity, getSeller: identity.seller,
  });

  app.post("/api/public/inspect", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!req.is("application/json") || (req.get("Origin") && req.get("Origin") !== origin)) return res.sendStatus(403);
    const input = z.object({ url: z.string().max(2048), authorized: z.literal(true) }).strict().safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "Confirm permission to inspect this public endpoint" });
    try {
      if (!await takeRequestSlot(db, "inspect:" + req.ip, 5) || !await takeRequestSlot(db, "inspect:total", 60, 86400)) {
        return res.status(429).json({ error: "Inspection limit reached. Try again later." });
      }
      const result = await runtime.upstream.inspect(input.data.url);
      return res.json(inspectTerms(result.status, result.data));
    } catch (err) {
      return res.status(err instanceof Problem ? err.status : 502).json({ error: err instanceof Problem
        ? err.message : "The endpoint did not return readable public metadata." });
    }
  });

  app.post("/api/contact", async (req, res, next) => {
    if (!req.is("application/json") || (req.get("Origin") && req.get("Origin") !== origin)) return res.sendStatus(403);
    const submission = contact.safeParse(req.body);
    if (!submission.success) return res.status(400).json({ error: "Check the contact form fields and try again." });
    if (!contactBridge) return res.status(503).json({ error: "Contact form is temporarily unavailable." });
    try {
      if (!await takeRequestSlot(db, "contact:" + req.ip, 3)) {
        return res.set("Retry-After", "900").status(429).json({ error: "Too many messages. Try again in a few minutes." });
      }
      const response = await fetch(contactBridge, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submission.data), signal: AbortSignal.timeout(12_000),
      }).catch(() => undefined);
      if (!response?.ok) return res.status(503).json({ error: "Your message could not be sent. Try again shortly." });
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });
}
