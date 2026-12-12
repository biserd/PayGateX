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
