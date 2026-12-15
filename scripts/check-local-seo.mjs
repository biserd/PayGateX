// Exercise the Worker routing and the post-deploy verifier against dist/public without network access.
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { publicDemo, publicDemoSchema } from "../shared/public-demo.ts";
import { siteOrigin } from "../shared/public-pages.ts";

const worker = await build({
  entryPoints:["deploy/cloudflare/worker.js"], bundle: true, write:false, platform:"node", format:"esm",
  plugins:[{name:"offline",setup(b) {
    b.onResolve({filter:/^cloudflare:workers$/}, () => ({path:"workers",namespace:"offline"}));
    b.onLoad({filter:/.*/,namespace:"offline"}, () => ({contents:"export class DurableObject {} export class WorkerEntrypoint {}"}));
  }}],
});
const app = (await import("data:text/javascript;base64,"+Buffer.from(worker.outputFiles[0].contents).toString("base64"))).default;
const root = resolve("dist/public");
const sample = { ...publicDemo, schema: JSON.stringify(publicDemoSchema), checked: new Date().toISOString(), outcome:"reachable" };
const env = {
  PAYGATE_PUBLIC_URL:siteOrigin,
  WEB:{async fetch(request){
    const pathname = new URL(request.url).pathname;
    const file = resolve(root,"."+pathname);
    if (!file.startsWith(root+sep)) throw new Error("Invalid asset");
    try { return new Response(await readFile(file),{headers:{"Content-Type":file.endsWith(".html")?"text/html":"text/plain"}}); }
    catch { return new Response(null,{status:404}); }
  }},
  DB:{prepare(){return {all:async()=>({results:[sample]}),bind:id=>({first:async()=>id===sample.id?sample:null})};}},
};
globalThis.fetch = (url,init) => app.fetch(new Request(url,init),env);
for (const flag of ["PAYGATE_SUSPENDED", "PAYGATE_MAINNET_ENABLED"]) {
  for (const path of ["/x402/tools/", "/mcp/"]) {
    const blocked = await app.fetch(new Request(siteOrigin+path+sample.id,{method:"POST"}),{ ...env,[flag]:"1" });
    if (blocked.status !== 503 || !(await blocked.json()).error?.includes("suspended")) throw Error("Stop flag failed for "+path);
  }
}
for (const path of ["/api/seller/v1/operations", "/x402/tools/" + sample.id, "/mcp/" + sample.id, "/directory", "/services/" + sample.id]) {
  const paused = await app.fetch(new Request(siteOrigin + path), { ...env, PAYGATE_MAINTENANCE: "1" });
  if (paused.status !== 503 || paused.headers.get("Retry-After") !== "30") throw Error("Maintenance gate failed for " + path);
}
await import("./check-paygate-seo.mjs");

// Exercise the scheduled Worker with the real migrations, an offline site and synthetic events.
const { default: assert } = await import("node:assert/strict");
const { DatabaseSync } = await import("node:sqlite");
const { readdir } = await import("node:fs/promises");
const { collect } = await import("../deploy/growth/worker.js");
const db = new DatabaseSync(":memory:");
const migrations = "deploy/cloudflare/d1/";
for (const file of (await readdir(migrations)).filter(f => f.endsWith(".sql")).sort()) {
  db.exec(await readFile(migrations + file, "utf8"));
}
db.exec(`
  INSERT INTO seller_users(id,email,username) VALUES('test','fixture@example.test','fixture');
  INSERT INTO paygate_activation VALUES('test','/','direct','none',unixepoch('2026-12-06'),unixepoch('2026-12-07'),NULL);
  INSERT INTO paygate_funnel_daily VALUES('2026-12-14','sign_in','/','direct','none',2);
  PRAGMA query_only=1;
`);
const store = new Map();
const bindings = {
  DB: { prepare: sql => ({ bind: (...args) => ({ first: () => db.prepare(sql).get(...args) }) }) },
  REPORTS: {
    get: key => store.get(key),
    put: (key,value,options) => {
      assert(options.expirationTtl <= 400*86400);
      store.set(key,JSON.parse(value));
    },
  },
};
const offline = globalThis.fetch;
let requests = 0, external = 0, run;
globalThis.fetch = async (url,init) => {
  requests++;
  if (init?.redirect !== "manual") throw Error("Unexpected redirect behavior");
  const target = new URL(url);
  if (target.hostname === "api.github.com") return Response.json({ workflow_runs: run ? [run] : [] });
  if (["paygate402.com","www.paygate402.com"].includes(target.hostname)) return offline(url,init);
  external++;
  return new Response("fixture");
};
const today = Date.parse("2026-12-15T14:47Z");
const day = 86400000;
await collect(bindings,today);
const daily = store.get("daily/2026-12-15");
assert.equal(daily.audit.source,"cloudflare");
assert.equal(daily.audit.result,"success");
assert.equal(daily.google.status,"not connected");
assert.equal(daily.activation.signIns,2);
assert.deepEqual(daily.matureSevenDayCohort,{eligible:1,tested:1,published:0});
assert.equal(store.get("weekly/2026-12-15").changes.length,3);
assert.equal(store.get("monthly/2026-12-15").targets.length,daily.pages);
assert.equal(external,3);
const before = requests;
await collect(bindings,today+1000);
assert.equal(requests,before);
run = {created_at:new Date(today+day-1000).toISOString(),conclusion:"success"};
await collect(bindings,today+day);
assert.equal(store.get("latest").audit.source,"github");
await collect(bindings,today+2*day);
assert.equal(store.get("latest").audit.source,"cloudflare");
assert.equal(external,3);
assert.equal(store.get("latest").weekly,"2026-12-15");
assert.equal(store.get("latest").monthly,"2026-12-15");
db.close();
console.log("Verified private growth reports, Google disconnected, repeat guard, and missing, current and stale GitHub fallback");
