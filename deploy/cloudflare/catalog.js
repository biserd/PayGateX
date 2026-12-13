import { catalogList, catalogQuery, listing } from "../../shared/directory";
import { publicDemo } from "../../shared/public-demo";
import { prerenderedAsset } from "../../shared/public-pages";
import { detail, escape } from "../../shared/service-page";

const indexableDemo = row => row?.id === publicDemo.id && row.outcome === "reachable" &&
  Date.parse(row.checked) > Date.now() - 48 * 3600000;
const headers = { "Cache-Control": "private, no-store", "Content-Type": "text/html; charset=utf-8" };
export async function catalogResponse(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const match = /^\/services\/([0-9a-f-]{36})$/.exec(path);
  const api = path === "/api/public/directory" || path === "/api/public/directory/categories";
  if (path === "/sitemap.xml") {
    const base = await env.WEB.fetch(new Request(new URL(path, url)));
    if (!base.ok) return base;
    let result = await base.text();
    try {
      const demo = await env.DB.prepare(catalogQuery + " AND o.id=?1").bind(publicDemo.id).first();
      if (indexableDemo(demo)) result = result.replace("</urlset>",
        "  <url><loc>" + url.origin + "/services/" + publicDemo.id + "</loc></url>\n</urlset>");
    } catch { /* keep verified static entries during database outages */ }
    return new Response(request.method === "HEAD" ? null : result,
      {headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-cache" }});
  }
  if (!match && !api && path !== "/directory") return;
  const html = (body, status, extra) => new Response(request.method === "HEAD" ? null : body, {
    status, headers: { ...headers, ...extra },
  });
  try {
    if (match) {
      const query = catalogQuery.replace("SELECT o.id", "SELECT json_extract(o.config,'$.inputSchema') AS schema, o.id");
      const row = await env.DB.prepare(query + " AND o.id=?1").bind(match[1]).first();
      if (!row) return html('<a href="/directory">Service unavailable. Browse published services</a>', 404, { "X-Robots-Tag": "noindex" });
      return html(detail(row, url.origin), 200, indexableDemo(row)
        ? {} : { "X-Robots-Tag": "noindex" });
    }
    const { results } = await env.DB.prepare(catalogList).all();
    const items = results.map(row => listing(row, url.origin));
    if (api) return Response.json(path.endsWith("/categories") ? [...new Set(items.map(i => i.category))] : items,
      { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
    const asset = await env.WEB.fetch(new Request(new URL(prerenderedAsset("/directory"), url)));
    if (!asset.ok) throw new Error("missing directory");
    const preview = items.map(i => `<article><h2><a href="/services/${escape(i.id)}">${escape(i.name)}</a></h2>
      <p>${escape(i.description)}</p><p>${escape(i.price)} test USDC · HTTP and MCP</p></article>`).join("");
    const data = JSON.stringify(items).replaceAll("<", "\\u003c");
    const markup = (await asset.text()).replace(" data-prerendered", " data-catalog")
      .replace(/<div id="directory-loading">[^<]*<\/div>/, () => preview || "<p>No services have been published yet.</p>")
      .replace("</head>", () => '<script type="application/json" id="published-services">' + data + '</script></head>');
    return html(markup, 200);
  } catch {
    const retry = { "Retry-After": "5", "X-Robots-Tag": "noindex", "Cache-Control": "no-store" };
    return api ? Response.json({ error: "Directory temporarily unavailable" }, { status: 503, headers: retry })
      : html('<h1>Directory temporarily unavailable</h1><a href="/directory">Try again</a>', 503, retry);
  }
}

// Inspect at most three published metadata documents per run, never call tools.
export async function monitor(env) {
  const checks = catalogQuery.replace("SELECT o.id", "SELECT o.config->>'payTo' AS recipient, o.config->>'inputSchema' AS schema, o.id");
  const { results } = await env.DB.prepare(checks + " ORDER BY h.checked_at ASC, o.id LIMIT 3").all();
  for (const row of results) {
    const started = Date.now();
    let outcome = "unavailable";
    try {
      // The pinned Workers runtime rejects redirect: "error" before dispatch.
      // Never follow redirects. Only a successful response can pass validation.
      const inspect = () => env.APP.getByName("production").fetch(new Request(env.PAYGATE_PUBLIC_URL + "/x402/tools/" + row.id,
        { signal: AbortSignal.timeout(8000), redirect: "manual" }));
      let response = await inspect();
      // A sleeping container can return a transient 503 during initialization.
      for (let retry = 0; response.status === 503 && retry < 2; retry++) {
        await response.body?.cancel();
        await new Promise(resolve => setTimeout(resolve, 5000));
        response = await inspect();
      }
      if (response.ok) {
        const data = await response.json();
        const [whole, fraction = ""] = row.price.split(".");
        const amount = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
        outcome = data.x402Version === 2 && data.name === row.name && data.inputSchema?.type === "object"
          && data.payment?.network === "eip155:84532" && data.payment.scheme === "exact"
          && data.payment.asset?.toLowerCase() === "0x036cbd53842c5426634e7929541ec2318f3dcf7e"
          && data.payment.payTo?.toLowerCase() === row.recipient.toLowerCase()
          && JSON.stringify(data.inputSchema) === JSON.stringify(JSON.parse(row.schema))
          && data.payment.amount === String(amount) && data.price === row.price ? "reachable" : "mismatch";
      } else await response.body?.cancel();
    } catch { /* record unavailability without logging the request */ }
    await env.DB.prepare(`INSERT OR REPLACE INTO paygate_health(operation_id,revision,checked_at,latency_ms,outcome)
      VALUES(?,?,?,?,?)`).bind(row.id,row.revision,new Date().toISOString(),Date.now()-started,outcome).run();
    if (outcome !== "reachable") console.warn("PayGate402 metadata check", row.id, outcome);
  }
  await env.DB.prepare(`UPDATE paygate_purchases SET state = CASE WHEN state='settling' THEN 'payment_unknown' ELSE 'upstream_unknown' END,
    version=version+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id IN
    (SELECT id FROM paygate_purchases WHERE state IN ('settling','fulfilling') AND unixepoch(updated_at)<unixepoch()-90 LIMIT 100)`).run();
  const alerts = await env.DB.prepare(`SELECT count(*) AS total FROM paygate_events WHERE occurred_at >= unixepoch()-43200
    AND kind IN ('payment_unknown','upstream_unknown','payout.changed','delivery.failed')`).first();
  if (alerts?.total) console.warn("PayGate402 review pending", alerts.total);
  await env.DB.prepare(`UPDATE paygate_purchases SET result=NULL, input='{}', auth_cipher=NULL
    WHERE id IN (SELECT id FROM paygate_purchases WHERE state IN ('succeeded','failed','quoted')
    AND unixepoch(created_at)<unixepoch()-2592000 AND (result IS NOT NULL OR input!='{}' OR auth_cipher IS NOT NULL) LIMIT 100)`).run();
}
