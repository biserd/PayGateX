import { auditSite } from "../../scripts/check-site-seo.mjs";
import { checkSources } from "./signals.js";
import { googleStats } from "./google.js";

const day = 86400000;
const origin = "https://paygate402.com";
const date = time => new Date(time).toISOString().slice(0,10);
const json = (store,key,value,days=100) => store.put(key,JSON.stringify(value),{expirationTtl:days*86400});

// SQL is fixed and aggregate-only. Never load seller records, credentials, inputs or purchases.
async function totals(db, start, end) {
  const row = await db.prepare(`SELECT
    (SELECT count(*) FROM paygate_activation WHERE first_signed_in_at>=unixepoch(?1) AND first_signed_in_at<unixepoch(?2)) AS workspaces,
    (SELECT count(*) FROM paygate_activation WHERE first_tested_at>=unixepoch(?1) AND first_tested_at<unixepoch(?2)) AS firstTests,
    (SELECT count(*) FROM paygate_activation WHERE first_published_at>=unixepoch(?1) AND first_published_at<unixepoch(?2)) AS firstPublications,
    (SELECT count(*) FROM paygate_events WHERE occurred_at>=unixepoch(?1) AND occurred_at<unixepoch(?2) AND kind='delivery.succeeded') AS testnetDeliveries,
    (SELECT coalesce(sum(total),0) FROM paygate_funnel_daily WHERE day>=?1 AND day<?2 AND event='sign_in') AS signIns`).bind(start,end).first();
  return {from:start,untilExclusive:end,...row,independentRepeatDeliveries:null};
}

async function sitemap() {
  const response = await fetch(origin+"/sitemap.xml",{redirect:"manual",signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error("Sitemap unavailable");
  const paths = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]));
  if (!paths.length || paths.length>75 || paths.some(url=>url.origin!==origin || url.search || url.hash)) throw Error("Unexpected sitemap");
  return paths.map(url=>url.pathname);
}

async function publicRun() {
  const res = await fetch("https://api.github.com/repos/biserd/PayGateX/actions/workflows/paygate-production-seo.yml/runs?per_page=1",
    {redirect:"manual",headers:{"User-Agent":"PayGate402-growth","Accept":"application/vnd.github+json"},signal:AbortSignal.timeout(8000)});
  if (!res.ok) return null;
  const run = (await res.json()).workflow_runs[0];
  return run ? {id:run.id,commit:run.head_sha,time:run.created_at,result:run.conclusion??run.status} : null;
}

async function audit(github,now) {
  if (github?.result==="success" && now-Date.parse(github.time)<day) return {source:"github",result:"success"};
  // Also covers GitHub pausing scheduled workflows in inactive public repositories.
  const {issues,pages,links}=await auditSite(40);
  return {source:"cloudflare",result:issues.length?"failure":"success",pages,links,issues:issues.length};
}

export async function collect(env,now) {
  const kv=env.REPORTS;
  const today=date(now);
  const status=await kv.get("latest","json");
  if(status?.day===today && status.audit) return;
  const weekly=!status?.weekly || now-Date.parse(status.weekly)>=7*day;
  const monthly=!status?.monthly || now-Date.parse(status.monthly)>=30*day;
  const paths=await sitemap();
  const activation=await totals(env.DB,date(now-7*day),today);
  const prior=await totals(env.DB,date(now-14*day),date(now-7*day));
  const intro=await env.DB.prepare(`SELECT count(*) AS eligible,
    count(*) FILTER(WHERE first_tested_at BETWEEN first_signed_in_at AND first_signed_in_at+604800) AS tested,
    count(*) FILTER(WHERE first_published_at BETWEEN first_signed_in_at AND first_signed_in_at+604800) AS published
    FROM paygate_activation WHERE first_signed_in_at>=unixepoch(?1) AND first_signed_in_at<unixepoch(?2)`)
    .bind(date(now-14*day),date(now-7*day)).first();
  const github=await publicRun().catch(()=>null);
  const siteAudit=await audit(github,now);
  const google=await googleStats(env,now,weekly?paths:[]).catch(()=>({status:"unavailable"}));
  const focus=!activation.workspaces?"Sign-ins":activation.firstTests<activation.workspaces?"Sandbox setup":"Publication and recovery";
  const summary={day:today,pages:paths.length,github,audit:siteAudit,activation,prior,matureSevenDayCohort:intro,focus,google};
  if (weekly) {
    const previous=await kv.get("signals","json")??{};
    const changes=await checkSources(previous,3);
    await json(kv,"signals",previous,180);
    await json(kv,"weekly/"+today,{...summary,changes},365);
  }
  if (monthly) {
    const seed=await kv.get("primary","json")??{};
    const targets=paths.map(path=>({path,primary:seed[path]??null}));
    const missing=Object.keys(seed).filter(path=>!paths.includes(path));
    await json(kv,"monthly/"+today,{day:today,targets,missing,opportunities:google.opportunities??null,
      gaps:targets.filter(t=>!t.primary).map(t=>t.path),focus},400);
  }
  await json(kv,"daily/"+today,summary);
  await json(kv,"latest",{day:today,weekly:weekly?today:status.weekly,monthly:monthly?today:status.monthly,
    pages:paths.length,audit:siteAudit,google:google.status,github:github?.result??"unknown"},365);
}
export default {
  async scheduled(event,env) { await collect(env,event.scheduledTime); }
};
