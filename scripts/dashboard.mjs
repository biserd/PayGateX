// Operator only. Reads Wrangler JSON on disk and writes aggregates only to the terminal.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { decimal, micro } from "../shared/economics.ts";

function amount(row,key) {
  if(!Number.isSafeInteger(row[key]) || row[key]<0) throw Error("Missing or unsafe total for " + key);
  return BigInt(row[key]);
}
const label = value => String(value).replace(/[^A-Za-z0-9._ -]/g,"").slice(0,80);

export function dashboard(results, costs = {}) {
  if (!Array.isArray(results) || results.length !== 7 || results.some(item => item.success===false || !Array.isArray(item.results)))
    throw Error("Expected seven successful result sets from scripts/operations.sql");
  const [services,sellers,funnel,sources,events,incidents,hooks] = results.map(item=>item.results);
  const operations = services.map(row=>{
    const volume = amount(row,"test_atomic");
    const settled = amount(row,"settled");
    const verified = amount(row,"verified");
    const delivered = amount(row,"delivered");
    const base = {workspace:label(row.workspace), service:label(row.service), id:label(row.id),
      quoted:row.quotes, verified:row.verified, settled:row.settled, delivered:row.delivered,
      testUSDC:decimal(volume), meanTestUSDC:settled ? decimal(volume/settled) : "—",
      failed:row.failed, review:row.investigate, mismatches:row.mismatches, metadata:label(row.outcome ?? "pending")};
    // Costs must be supplied for the same lifetime interval as this operation.
    if(!Object.hasOwn(costs,row.id)) return {...base, costUSD:"unknown"};
    const inputs = costs[row.id];
    const value = key => {
      if(typeof inputs[key] !== "string") throw Error("Missing decimal string for " + key);
      return micro(inputs[key]);
    };
    const infra = value("infrastructure");
    const facilitator = value("facilitator");
    const platform = infra + facilitator + value("network") + value("monitoring") + value("support") + value("freeTools");
    const seller = value("upstream") + value("inference") + value("browser") + value("failedExecution") + value("refundReserve");
    return {...base, costUSD:decimal(platform), sellerCostUSD:decimal(seller),
      infraPerVerified:verified?decimal(infra/verified):"—", facilitatorPerSettlement:settled?decimal(facilitator/settled):"—",
      monitoring:inputs.monitoring, freeTools:inputs.freeTools, refundReserve:inputs.refundReserve,
      platformContributionUSD:decimal(-platform), sellerContributionUSD:decimal(-seller),
      costPerDelivery:delivered?decimal((platform+seller)/delivered):"—"};
  });
  return {
    "Base Sepolia by operation · lifetime":operations,
    "By seller · no commercial payments":sellers.map(r=>({workspace:label(r.workspace),
      deliveries:r.deliveries, testUSDC:decimal(amount(r,"seller_gross_test_atomic")), platformRevenueUSD:0, takeRate:"n/a"})),
    "First-touch cohort · 30 days":sources.map(r=>({source:label(r.source),signups:r.workspaces,
      tested:r.tested,published:r.published,withinFiveMinutes:r.published_in_five_minutes})),
    "Acquisition events · 30 days":funnel.map(r=>({day:label(r.day),source:label(r.source),
      landing:String(r.landing_path).replace(/[^a-z0-9/-]/g,"").slice(0,100),event:label(r.event),events:r.events})),
    "Payment and operation events · 24 hours":events.map(r=>({kind:label(r.kind),events:r.events})),
    "Open cases · first 50 only":Object.entries(incidents.reduce((counts,r)=>{
      const state=label(r.state); counts[state]=(counts[state]??0)+1; return counts;
    },Object.create(null))).map(([state,total])=>({state,total})),
    "Webhook queue":hooks.map(r=>({status:label(r.status),deliveries:r.deliveries})),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = async file => JSON.parse((await readFile(file,"utf8")).replace(/^\uFEFF/,""));
  if (!process.argv[2]) throw Error("Provide the private path to the Wrangler JSON report");
  const report = dashboard(await read(process.argv[2]),process.argv[3] ? await read(process.argv[3]) : {});
  for(const [name,rows] of Object.entries(report)) {
    console.log(name);
    if(rows.length) console.table(rows);
    else console.log("No records");
  }
}
