// Optional service account with read-only access to these two properties only.
// Nothing below runs with a personal session or a developer's browser cookies.
const siteUrl="sc-domain:paygate402.com";
const tokenUrl="https://oauth2.googleapis.com/token";
const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const part=value=>b64(enc.encode(JSON.stringify(value)));

async function token(account) {
  const key=Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g,"")),c=>c.charCodeAt(0));
  const signer=await crypto.subtle.importKey("pkcs8",key,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const iat=Math.floor(Date.now()/1000);
  const body=part({alg:"RS256",typ:"JWT"})+"."+part({iss:account.client_email,iat,exp:iat+900,aud:tokenUrl,
    scope:"https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly"});
  const signed=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",signer,enc.encode(body));
  const response=await fetch(tokenUrl,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(10000),
    body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:body+"."+b64(new Uint8Array(signed))})});
  const auth=(await response.json()).access_token;
  if (!auth) throw Error("Google authorization unavailable");
  return auth;
}

export async function googleStats(env,now,paths) {
  if (!env.GOOGLE_READONLY_ACCOUNT) return {status:"not connected",indexing:null,opportunities:null,search:null,ga4:null};
  const bearer=await token(JSON.parse(env.GOOGLE_READONLY_ACCOUNT));
  async function post(url,body) {
    const response=await fetch(url,{method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),
      headers:{"Authorization":"Bearer "+bearer,"Content-Type":"application/json"},body:JSON.stringify(body)});
    if (!response.ok) throw Error("Google data unavailable");
    return response.json();
  }
  const date=n=>new Date(now-n*86400000).toISOString().slice(0,10);
  const range=offset=>({startDate:date(9+offset),endDate:date(3+offset)});
  const search=body=>post("https://www.googleapis.com/webmasters/v3/sites/"+encodeURIComponent(siteUrl)+"/searchAnalytics/query",body);
  const ga=interval=>post("https://analyticsdata.googleapis.com/v1beta/properties/516440688:runReport",{
    dateRanges:[interval],metrics:[{name:"activeUsers"},{name:"sessions"},{name:"screenPageViews"},{name:"keyEvents"}],
  }).then(data=>data.rows?.[0]?.metricValues.map(m=>Number(m.value))??null);
  const stats={status:"connected",search:[],ga4:[],opportunities:null,indexing:null};
  for (const offset of [0,7]) {
    const interval=range(offset);
    stats.search.push({interval,totals:await search(interval).then(r=>r.rows?.[0]??null).catch(()=>null)});
    stats.ga4.push({interval,usersSessionsViewsKeyEvents:await ga(interval).catch(()=>null)});
  }
  if (!stats.ga4[0].usersSessionsViewsKeyEvents || !stats.search[0].totals) stats.status="partial";
  if (paths.length) {
    const rows=await search({startDate:date(30),endDate:date(3),dimensions:["query","page"],rowLimit:500})
      .then(x=>x.rows??[]).catch(()=>null);
    stats.opportunities=rows?.filter(r=>r.impressions>0 && r.position>=8 && r.position<=20 &&
      paths.includes(r.keys[1].replace(/^https:\/\/paygate402\.com/,"")) && !/[@?]|\d{8}/.test(r.keys[0]))
      .sort((a,b)=>b.impressions-a.impressions).slice(0,25)??null;
    stats.indexing={};
    for (const path of paths) {
      const result=await post("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
        {siteUrl,inspectionUrl:"https://paygate402.com"+path}).catch(()=>null);
      const index=result?.inspectionResult?.indexStatusResult;
      stats.indexing[path]=index?{verdict:index.verdict,coverage:index.coverageState,lastCrawl:index.lastCrawlTime}:null;
    }
  }
  return stats;
}
