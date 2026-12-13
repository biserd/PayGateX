import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import Stripe from "stripe";
import { dashboard } from "./dashboard.mjs";
import { sqliteFixture } from "./paygate-d1-fixture";
import { billingEvent, entitlement } from "../server/cloudflare/billing";
import { hookService, signature, validWebhook } from "../server/cloudflare/hooks";
import { upstreamPolicy, publicIp } from "../server/paygate/upstream";
import { prepareDiscovery, inspectTerms } from "../server/paygate/discovery";
import { network, asset, requirements } from "../server/paygate/payment";
import { decision, paymentPolicy, Breaker } from "../server/paygate/policy";
import { parseSpec, report } from "../shared/operation-preview";
import { selectServices } from "../shared/directory";
import { economics, defaults } from "../shared/economics";
import { publicDemo, publicDemoSchema } from "../shared/public-demo";
import { catalogResponse, monitor } from "../deploy/cloudflare/catalog.js";
import { manifest, Seller, changedFields } from "../sdk/seller";
import { PaygateStore } from "../server/paygate/store";

const cleanup: Array<() => Promise<unknown>> = [];
const db = await sqliteFixture(cleanup);
const config = { name: publicDemo.name, description: publicDemo.description, price: publicDemo.price, method: "GET" as const,
  url:"https://api.example.com/forecast", inputSchema: publicDemoSchema, payTo: publicDemo.payTo,
  mappings: ["city","days"].map(input => ({input, in:"query" as const, name:input})) };
const terms = requirements(config);
const context = { seller: "demo", operation: publicDemo.id, terms };
const policy = paymentPolicy(true);
assert.equal(decision(policy,context),"allow");
assert.equal(decision({...policy,suspended:true},context),"unavailable");
assert.equal(decision({...policy,maxAtomic:1n},context),"deny");
assert.equal(decision(policy,{...context,screening:"uncertain"}),"review");
const production = { ...context, screening:"clear" as const, verified:true, terms: { ...terms,
  network:"eip155:8453" as const,asset:"0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" } };
const pilot = { ...policy,environment:"mainnet-simulation" as const,enabled:true,
  approved:{seller:"demo",operation:publicDemo.id,payTo:config.payTo,expiresAt:Date.now()+60000} };
assert.equal(decision(pilot,production),"allow");
assert.equal(decision({...pilot,environment:"mainnet"},production),"unavailable");
assert.equal(decision(pilot,{...production,seller:"different"}),"deny");
assert.equal(decision(pilot,{...production,operation:"other"}),"deny");
const breaker = new Breaker();
for (let n=0;n<3;n++) breaker.failure();
assert.throws(() => breaker.check());
breaker.reset();
breaker.check();
for (const ip of ["::1","::ffff:127.0.0.1","192.168.0.1","0.0.0.0","169.254.169.254","100.64.0.1"]) assert(!publicIp(ip));
assert.equal(inspectTerms(200,{x402Version:2,payment:terms}).baseSepoliaUSDC,true);
assert.throws(() => inspectTerms(402,"bogus"));
const yaml = `openapi: 3.1.0
servers: [{url: https://example.com}]
components:
  schemas:
    City: {type: string, enum: [Sofia]}
paths:
  /weather:
    get:
      parameters:
        - name: city
          in: query
          schema: {$ref: "#/components/schemas/City"}`;
assert.equal(report(parseSpec(yaml))[0].config?.mappings.length,1);
assert.throws(() => report(parseSpec(yaml.replace("#/components/schemas/City","https://example.org/schema"))));
assert.throws(() => parseSpec("a: &a [1]\nb: *a"));
assert.equal(economics(defaults)["Gross seller volume"],"19.6");
assert.equal(economics(defaults)["Platform revenue"],"0");
assert.throws(() => economics({...defaults,feePercent:"101"}));
for (const name of ["aihackr_markdown","aihackr_links","nyc_school_search"]) {
  const example = manifest.parse(JSON.parse(await readFile("examples/portfolio/" + name + ".json","utf8")));
  assert.equal(example.approval,"fixture-only");
}
console.log("PASS policy, sandbox separation, suspension, breaker, IP denial, inspection, YAML, pricing and manifests");
const op = publicDemo.id;
await db.query("INSERT INTO seller_users(id,email,username) VALUES('demo','demo@example.test','demo')");
const store = new PaygateStore(db,"sqlite");
const created = (await store.create(op,"demo",config,null))!;
const beforeFetch = globalThis.fetch;
const keyForTest = "pk_live_" + "a".repeat(64);
const client = new Seller("testnet",keyForTest);
const simulated = { ...config, id:op, status:"draft" as const, revision:1, tested:false, hasAuth:false };
assert(!JSON.stringify(client).includes(keyForTest));
assert.deepEqual(changedFields(simulated,{...config,price:"0.04"}),["price"]);
assert.throws(()=>new Seller("mainnet" as any,keyForTest));
const requests:string[]=[];
try {
  globalThis.fetch = async (input,init) => {
    assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init?.headers).get("authorization"),"Bearer "+keyForTest);
    const url=new URL(String(input));
    assert.equal(url.origin,"https://paygate402.com");
    requests.push(init?.method+" "+url.pathname.replace("/api/seller/v1/operations/"+op,""));
    return Response.json(simulated);
  };
  await client.get(op);
  await client.draft(config,undefined,{id:op,revision:1});
  await client.test(op,2,publicDemo.input);
  await client.publish(op,2);
  await client.price(op,3,"0.03");
  await client.pause(op,4);
} finally { globalThis.fetch=beforeFetch; }
assert.deepEqual(requests,["GET ","PUT ","POST /test","POST /publish","PATCH /price","POST /pause"]);
console.log("PASS TypeScript SDK request contract, testnet selection, redaction and drift");
const tested = (await store.tested(created))!;
const published = (await store.status(tested,"published"))!;
const quote = async (id:string) => (await store.quote(published,id,"0".repeat(64),{}, {url:"https://example.org"},terms))!;
const auth = { from:config.payTo, to:config.payTo, value:terms.amount, validAfter:"0", validBefore:"1", nonce:"1" };
const first = await quote("first");
const next = await quote("next");
assert(await store.claim(first,published,"nonce",auth,{...policy,maxDaily:1}));
assert(!await store.claim(next,published,"nonce2",auth,{...policy,maxDaily:1}));
assert(!await store.claim(next,published,"nonce2",auth,{...policy,dailyAtomic:39999n}));
await db.query("UPDATE paygate_purchases SET updated_at=datetime('now','-10 minutes') WHERE id='first'");
const reportSql = await readFile("scripts/operations.sql", "utf8");
const sets = [];
for (const sql of reportSql.split(";").filter(item => item.trim())) sets.push({results:(await db.query(sql)).rows});
const costs = {infrastructure:"0.005",facilitator:"0",network:"0",monitoring:"0.002",support:"0",freeTools:"0",
  upstream:"0",inference:"0",browser:"0",failedExecution:"0",refundReserve:"0"};
assert.equal(Object.values(dashboard(sets,{[op]:costs}))[0][0].platformContributionUSD,"-0.007");
assert.equal(Object.values(dashboard(sets))[0][0].costUSD,"unknown");
assert.throws(()=>dashboard(sets,{[op]:{...costs,monitoring:undefined}}));
assert(!JSON.stringify(dashboard(sets)).includes('"operation_id"'));
const probes: Request[] = [];
const env = {
  PAYGATE_PUBLIC_URL:"https://paygate402.com",
  WEB: { fetch: async (request:Request) => new Response(request.url.endsWith("/sitemap.xml") ? "<urlset></urlset>" : '<head></head><div data-prerendered><div id="directory-loading">Wait</div></div>') },
  APP: { getByName: () => ({fetch:async (request:Request) => {
    probes.push(request);
    return Response.json({name:config.name,price:config.price,x402Version:2,payment:terms,inputSchema:config.inputSchema});
  }}) },
  DB: { prepare: (sql:string) => {
    let params:any[]=[];
    const adapter = {
      bind(...args:unknown[]){params=args;return adapter;},
      all:async () => ({ results: (await db.query(sql,params)).rows }),
      first:async () => (await db.query(sql,params)).rows[0],
      run:async () => db.query(sql.replace(/\?(?!\d)/g,()=>"$"+(++index)),params),
    };
    let index=0;
    return adapter;
  } },
};
await db.query("UPDATE paygate_purchases SET state='fulfilling',updated_at=datetime('now','-10 minutes') WHERE id='next'");
await monitor(env);
assert.deepEqual(probes.map(r=>[r.method,r.url,r.redirect]),[
  ["GET",env.PAYGATE_PUBLIC_URL+"/x402/tools/"+op,"manual"],
]);
assert.equal((await store.purchase("next"))?.state,"upstream_unknown");
assert.equal((await store.purchase("first"))?.state,"payment_unknown");
const page = (path:string, bindings:unknown=env) => catalogResponse(new Request(env.PAYGATE_PUBLIC_URL+path),bindings);
assert.equal((await page("/directory",{ DB:{}})).status,503);
assert((await (await page("/directory")).text()).includes(publicDemo.name));
assert((await (await page("/sitemap.xml")).text()).includes("/services/" + op));
const entries = await (await page("/api/public/directory")).json();
assert.equal(entries[0].outcome,"reachable");
assert.equal(selectServices(entries,{search:"wEather",transport:"mcp",max:"0.02"}).length,1);
assert.equal(selectServices(entries,{environment:"mainnet"}).length,0);
assert.equal(selectServices(entries,{max:"0.01"}).length,0);
const detail = await (await page("/services/"+op)).text();
assert(detail.includes("Sample result") && !detail.includes(config.url));
let redirects = 0;
await monitor({...env,APP:{getByName:()=>({fetch:async()=>{
  redirects++;
  return Response.redirect("https://example.invalid/");
}})}});
assert.equal(redirects,1);
assert.equal((await (await page("/api/public/directory")).json())[0].outcome,"unavailable");
assert.equal((await page("/services/"+op)).headers.get("X-Robots-Tag"),"noindex");
assert(!(await (await page("/sitemap.xml")).text()).includes("/services/"+op));
await monitor(env);
assert.equal((await page("/services/"+op)).headers.get("X-Robots-Tag"),null);
assert((await (await page("/sitemap.xml")).text()).includes("/services/"+op));
console.log("PASS metadata GET rejects redirects and restores demo eligibility after recovery");
const time = String(Math.floor(Date.now()/1000));
const mac = signature("key",time,"body");
assert(validWebhook("key",time,"body",mac));
assert(!validWebhook("key",time,"altered",mac));
assert(!validWebhook("key","1000000000","body",mac));
let deliverStatus=204;
const sent:string[]=[];
const hooks = hookService(db,{ ...upstreamPolicy(),validateHook:async()=>{},deliver:async (_url,body,t,sig)=>{
  assert(validWebhook(key!,t,body,sig)); sent.push(body); return deliverStatus;
}}, Buffer.alloc(32,1));
const {secret:key} = await hooks.configure(op,{destination:"https://example.org/hooks"});
await store.status(published,"paused");
await Promise.all([hooks.dispatch(),hooks.dispatch()]);
assert.equal(sent.length,1);
assert(!sent[0].includes(config.payTo));
deliverStatus=503;
await db.query("INSERT INTO paygate_events(operation_id,kind) VALUES($1,'delivery.failed')",[op]);
for(let attempt=1;attempt<=5;attempt++){
  await db.query("UPDATE paygate_outbox SET next_at=unixepoch() WHERE status='retry'");
  await hooks.dispatch();
}
await hooks.dispatch();
assert.equal(sent.length,6);
assert.equal(new Set(sent.slice(1)).size,1);
assert.equal((await db.query("SELECT * FROM paygate_outbox WHERE status='dead' AND attempts=5 AND next_at IS NULL")).rows.length,1);
assert.equal((await page("/services/"+op)).status,404);
assert(!(await (await page("/sitemap.xml")).text()).includes("/services/"));
assert.deepEqual(await (await page("/api/public/directory")).json(),[]);
console.log("PASS durable caps, stale settlement, monitoring, edge directory, service privacy, signed event and concurrent lease");
const stripe = new Stripe("sk_test_local");
const secret = "whsec_fixture";
await db.query("INSERT INTO paygate_test_billing(workspace,customer,subscription) VALUES('demo','cus_demo','sub_demo')");
async function event(id:string,status:string,created:number,live=false) {
  const payload = JSON.stringify({id,type:"customer.subscription.updated",created,livemode:live,
    data:{object:{id:"sub_demo",customer:"cus_demo",status,items:{data:[{price:{id:"price_dev"}}]}}}});
  const header = stripe.webhooks.generateTestHeaderString({payload,secret});
  return billingEvent(db,Buffer.from(payload),header,secret,["price_dev"]);
}
await assert.rejects(billingEvent(db,Buffer.from("{}"),"invalid",secret,[]));
await assert.rejects(event("evt_live","active",100,true));
await event("evt_1","active",100);
await event("evt_1","active",100);
assert.equal(await entitlement(db,"demo"),"price_dev");
assert.equal(await entitlement(db,"other"),"sandbox");
await event("evt_2","canceled",200);
await event("evt_3","active",150);
assert.equal(await entitlement(db,"demo"),"sandbox");
const now = Math.floor(Date.now()/1000);
await event("evt_4","active",now-100);
await event("evt_5","past_due",now-1);
assert.equal(await entitlement(db,"demo"),"price_dev");
await db.query("UPDATE paygate_test_billing SET grace_until=unixepoch()-1 WHERE workspace='demo'");
await event("evt_6","past_due",now);
assert.equal(await entitlement(db,"demo"),"sandbox");
console.log("PASS Stripe fixture signature, live rejection, replay, tenant isolation, cancellation and out-of-order delivery");
const declaration = prepareDiscovery(config);
assert.equal(declaration.valid,true);
console.log("PASS Bazaar metadata for both transports",network,asset);
for (const close of cleanup) await close();
