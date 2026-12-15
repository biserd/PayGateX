// Only fixed, first-party destinations and reviewed labels can enter a build.
// No customer data, external page text or search terms are used as source code.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { indexablePages, siteOrigin } from "../shared/public-pages.ts";
import { publicDemo } from "../shared/public-demo.ts";

const file = "client/src/docs/next-steps.json";
const steps = JSON.parse(readFileSync(file,"utf8"));
const routes = [
  ["dashboard", "/tools/openapi-to-x402", "Check your OpenAPI operation before importing it"],
  ["testnet-demo", "/tools/x402-validator", "Inspect an x402 endpoint before signing"],
  ["buyer-payments", "/tools/x402-payment-simulator", "Practice payment recovery in the simulator"],
  ["openapi", "/docs/seller/dashboard", "Test your operation in the Dashboard"],
  ["api-monetization", "/tools/x402-pricing-calculator", "Estimate costs for your own API traffic"],
  ["api", "/docs/seller/openapi", "Map inputs from an OpenAPI operation"],
  ["discovery", "/directory", "Browse published HTTP endpoints and MCP tools"],
  ["recovery", "/tools/x402-payment-simulator", "Try recovering a simulated payment"],
  ["costs", "/docs/seller/dashboard", "Set your price and run a sandbox call"],
  ["inspect", "/docs/seller/testnet-demo", "Try the forecast over HTTP and MCP"],
].map(([slug,href,label])=>({slug,path:"/docs/seller/"+slug,href,label}));
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const [mode]=process.argv.slice(2);
assert(["plan","apply","verify"].includes(mode));
for(const {path,href} of routes) {
  assert(indexablePages.has(path) && indexablePages.has(href) && path!==href);
}
for(const [path,step] of Object.entries(steps)) {
  const approved=routes.find(r=>r.path===path);
  assert(approved && approved.href===step.href && approved.label===step.label, "Unrecognized destination on "+path);
}
const source=readFileSync("client/src/docs/sellerDocs.tsx","utf8");
const packages=JSON.parse(readFileSync("package.json","utf8")).dependencies;
for (const name of ["@x402/core","@x402/fetch","@x402/evm","@x402/mcp","@modelcontextprotocol/sdk"]) {
  assert(source.includes(name+"@"+packages[name]),"Check buyer examples against "+name);
}
assert(source.includes("Base Sepolia") && source.includes("publicDemo.price") && publicDemo.price==="0.02",
  "Review the testnet guide against the shipped sample");
async function article(path) {
  const res=await fetch(siteOrigin+path,{redirect:"error",signal:AbortSignal.timeout(15000)});
  assert.equal(res.status,200,path);
  const html=await res.text();
  const section=html.split('data-testid="page-content"')[1]?.split("</main>")[0];
  assert(section,"Missing server-rendered article at "+path);
  return section;
}
function alreadyChangedToday(){
  if(!Object.keys(steps).length) return false;
  const ts=Number(git("log","-1","--format=%ct","--",file))*1000;
  const date=ms=>new Date(ms).toLocaleDateString("en-US",{timeZone:"America/New_York"});
  return date(ts)===date(Date.now());
}
let reconcile=false;
if(mode!=="apply"){
  for (const [path,{href}] of Object.entries(steps)) {
    const body=await article(path);
    const anchors=body.match(/<a\b[^>]*\bdata-growth-link\b[^>]*>/g)??[];
    if(!anchors.some(tag=>tag.includes('href="'+href+'"'))){
      assert(mode==="plan","Missing next step on "+path);
      reconcile=true;
      break;
    }
  }
}
if(mode==="verify"){
  console.log("Verified",Object.keys(steps).length,"guide links on production");
} else if(reconcile){
  console.log("A committed next step is missing in production. Retry the tested release before adding links.");
  if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,"reconcile=true\n");
} else {
  let choice;
  if(!alreadyChangedToday()){
    for(const route of routes){
      if(steps[route.path]) continue;
      const html=await article(route.path);
      if(html.includes('href="'+route.href+'"') || html.includes("data-growth-link")) continue;
      const target=await fetch(siteOrigin+route.href,{redirect:"error",signal:AbortSignal.timeout(15000)});
      const targetBody=await target.text();
      assert(target.ok && !/noindex/i.test(target.headers.get("x-robots-tag")??"") && targetBody.includes("<h1"),
        "Missing public target "+route.href);
      choice=route;
      break;
    }
  }
  if(mode==="apply"){
    assert(choice && process.env.SUGGESTION===choice.slug,"Suggestion is stale or outside the reviewed list");
    steps[choice.path]={href:choice.href,label:choice.label};
    writeFileSync(file,JSON.stringify(steps,null,2)+"\n");
  }else if(process.env.GITHUB_OUTPUT){
    appendFileSync(process.env.GITHUB_OUTPUT,"suggestion="+(choice?.slug??"")+"\n");
  }
  console.log(choice ? "Missing next step from "+choice.path+" to "+choice.href :
    "No eligible change today. Keep the current release.");
}
