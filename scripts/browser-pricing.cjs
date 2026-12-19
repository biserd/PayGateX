const assert = require("node:assert/strict");
const path = require("node:path");
const origin = "https://paygate402.com";
const calc = "/tools/x402-pricing-calculator";
const root = path.resolve(__dirname, "../dist/public");

// Use production's origin with intercepted assets and a stubbed tag. No live analytics or seller writes.
module.exports = async function pricing(browser) {
  for (const width of [390,1280]) {
    const ctx = await browser.newContext({viewport:{width,height:850},permissions:["clipboard-read","clipboard-write"]});
    const errors = [];
    let samples = 0, tags = 0, signedIn = false;
    await ctx.route("**/*",async route=>{
      const url = new URL(route.request().url());
      const p = url.pathname;
      if (url.hostname==="www.googletagmanager.com") {
        tags++;
        return route.fulfill({contentType:"application/javascript",body:"/* isolated test */"});
      }
      if (url.origin!==origin) return route.abort();
      if (route.request().method()!=="GET") { errors.push(p); return route.abort(); }
      if (p==="/api/user") return route.fulfill(signedIn ? {json:{id:"fixture",role:"member"}} : {status:401,json:{}});
      if (p==="/api/seller/v1/operations") return route.fulfill({json:[{id:"draft",status:"draft",name:"existing",price:"1"}]});
      if (p==="/api/demo/forecast") {
        assert.equal(url.search,"?city=Sofia&days=2");
        return ++samples===1 ? route.fulfill({status:503,json:{}}) :
          route.fulfill({json:{city:"Sofia",forecast:["Cloudy","Sunny"],synthetic:true}});
      }
      const file = p.startsWith("/assets/") || p==="/favicon.svg" ? p :
        ["/auth","/dashboard"].includes(p)?"/index.html":"/__pages"+(p==="/" ? "/home":p)+".html";
      const full=path.resolve(root,"."+file);
      if(!full.startsWith(root+path.sep)) return route.abort();
      try {await route.fulfill({path:full});}catch{await route.abort();}
    });
    const page=await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror",e=>errors.push(e.message));
    const button=name=>page.getByRole("button",{name,exact:true});
    const actions=()=>page.evaluate(()=>window.dataLayer?.map(item=>Array.from(item))||[]);
    const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+width);
    await page.goto(origin+calc+"?utm_source=github&utm_medium=referral&utm_campaign=x402-quickstart",
      {referer:"https://github.com/example/private?never-log=this"});
    await page.getByText("$14.60",{exact:true}).waitFor();
    const config=(await actions()).find(row=>row[0]==="config")[2];
    assert.equal(config.page_location,origin+calc);
    assert.equal(config.page_referrer,"https://github.com/");
    assert.equal(config.campaign_source,"github");
    assert.equal(config.campaign_name,"x402-quickstart");
    assert.equal(config.campaign_medium,"referral");
    await fits();
    await button("AI inference").click();
    const price=page.getByLabel(/Price per call/);
    assert.equal(await price.inputValue(),"0.05");
    await price.fill("0.1234567");
    await page.getByText("Check inputs").waitFor();
    assert.equal(await button("Run a free sample call").count(),0);
    await price.fill("0.037501");
    await button("Copy estimate link").click();
    await page.getByText("Estimate link copied.").waitFor();
    const url=await page.evaluate(()=>navigator.clipboard.readText());
    assert(url.startsWith(origin+calc+"#estimate-v1="));
    await button("Run a free sample call").click();
    await button("Retry sample call").click();
    await page.getByText("Sample returned HTTP 200").waitFor();
    await fits();
    const events=await actions();
    assert.deepEqual(events.filter(row=>row[0]==="event").map(row=>row[1]),
      ["pricing_edited","estimate_shared","sample_started","sample_failed","sample_completed"]);
    assert(!/0\.037501|never-log|estimate-v1|utm_source/.test(JSON.stringify(events)));
    await page.goto(url);
    await page.waitForFunction(()=>document.querySelector('input')?.value==="0.037501");
    assert.equal(page.url(),origin+calc);
    assert(!JSON.stringify(await actions()).includes("0.037501"));
    // Hold the callback until the event is observed. On mobile leave the
    // tag silent to exercise the fallback used with an ad blocker.
    if (width===1280) {
      await page.evaluate(()=>{
        window.dataLayer.push = function(item) {
          if (item[1]==="setup_started" && typeof item[2].event_callback==="function") {
            sessionStorage.setItem("setup","observed");
            item[2].event_callback();
          }
          return Array.prototype.push.call(this,item);
        };
      });
    }
    await button("Use this price with my API").click();
    await page.getByText(/New API at 0.037501/).waitFor();
    assert.equal((await actions()).length,0);
    if(width===1280) assert.equal(await page.evaluate(()=>sessionStorage.getItem("setup")),"observed");
    signedIn=true;
    const next=await ctx.newPage();
    await next.goto(origin+"/dashboard");
    await next.getByText(/New draft · 0.037501/).waitFor();
    await next.getByRole("button",{name:"Fill with sample forecast"}).click();
    assert.equal(await next.getByLabel(/Price per call/).inputValue(),"0.037501");
    assert.equal(await next.getByLabel(/Payout wallet/).inputValue(),"");
    assert.equal(await next.getByLabel("Upstream URL").inputValue(),origin+"/api/demo/forecast");
    await next.getByText("Discard and return to Dashboard").click();
    await next.getByText("existing",{exact:true}).waitFor();
    assert.equal(await next.evaluate(()=>localStorage.getItem("paygate.price.v1")),null);
    const before=tags;
    for(const suffix of ["?token=never-log","#token=never-log","?utm_source=unknown-email"]) {
      await page.goto(origin+calc+suffix);
      assert.equal((await actions()).length,0);
    }
    assert.equal(tags,before);
    await page.goto(origin+calc+"#estimate-v1=bad");
    await page.getByText(/Invalid estimate link/).waitFor();
    assert.equal(await price.inputValue(),"0.02");
    await page.evaluate(()=>localStorage.setItem("paygate.price.v1",JSON.stringify({price:"0.5",until:Date.now()-1})));
    await page.goto(origin+"/dashboard");
    await page.getByText("existing",{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem("paygate.price.v1")),null);
    await page.goto(origin+"/#how-it-works",{referer:"https://www.google.com/search?q=never-log"});
    assert.equal((await actions()).find(row=>row[0]==="config")[2].page_referrer,"https://www.google.com/");
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log("PASS",width,"pricing, sample retry, safe attribution, share, cross-tab draft and discard");
  }
};
