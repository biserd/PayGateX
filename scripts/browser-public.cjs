const assert = require("node:assert/strict");
const { chromium } = require("node:module").createRequire(require("node:path").resolve("dist/browser/package.json"))("playwright-core");
const path = require("node:path");
const root = path.resolve(__dirname,"../dist/public");
const nextSteps = require("../client/src/docs/next-steps.json");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
  try {
    await require("./browser-pricing.cjs")(browser);
    const page = await browser.newPage({viewport:{width:390,height:844}});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const fixture = {id:"demo",name:"sample_weather_forecast",description:"Sample forecast",price:"0.02",category:"Weather",url:"/x402/tools/demo",network:"base-sepolia",environment:"testnet",mcp:"/mcp/demo"};
    let reads = 0;
    await page.route("**/*",async route=>{
      const url = new URL(route.request().url());
      if(url.hostname!=="localhost") return route.abort();
      const p = url.pathname;
      if(p==="/api/user") return route.fulfill({status:401,json:{}});
      if(p==="/api/public/directory") return ++reads===1 ? route.fulfill({status:503,json:{}}) : route.fulfill({json:[fixture]});
      if(p==="/api/public/inspect") return route.fulfill({json:{type:"Metadata only",amountAtomic:"20000"}});
      const file = p.startsWith("/assets/")||p==="/favicon.svg"?p:"/__pages"+(p==="/" ? "/home" : p)+".html";
      if(!path.resolve(root,"."+file).startsWith(root)) return route.abort();
      try { return await route.fulfill({path:path.resolve(root,"."+file)}); } catch {return route.abort();}
    });
    for(const size of [390,1280]) {
      await page.setViewportSize({width:size,height:850});
      for(const p of ["/","/directory","/tools/x402-pricing-calculator","/tools/openapi-to-x402","/tools/x402-payment-simulator","/tools/x402-validator"]){
        await page.goto("http://localhost"+p,{waitUntil:"load",timeout:45000});
        await page.locator("h1").waitFor();
        if(p==="/directory"){
          await page.getByText("View inputs and connections").waitFor();
          await page.getByRole("searchbox").fill("missing");
          await page.getByText("Clear filters").click();
          await page.getByText("View inputs and connections").waitFor();
        }
        if(p.endsWith("calculator")){
          await page.getByLabel("Monthly attempts").fill("0");
          await page.getByText("Check inputs").waitFor();
        }
        if(p.endsWith("openapi-to-x402")){
          const downloaded = page.waitForEvent("download");
          await page.getByText("Download draft manifest").click();
          assert.equal((await downloaded).suggestedFilename(),"paygate.json");
          await page.locator("textarea").fill("openapi: 3.1.0");
          await page.getByText("No operations found under paths").waitFor();
        }
        if(p.endsWith("simulator")){
          for(let i=0;i<8;i++) await page.locator("main section button").click();
          await page.getByText(/Recovered without another payment/).waitFor();
        }
        if(p.endsWith("validator")){
          const submit=page.getByRole("button",{name:"Inspect endpoint"});
          assert(await submit.isDisabled());
          await page.getByRole("checkbox").check();
          await submit.click();
          await page.getByText(/Metadata only/).waitFor();
        }
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1), p+" overflow "+size);
        console.log("PASS",size,p);
      }
      for (const [path,step] of Object.entries(nextSteps)) {
        await page.goto("http://localhost"+path,{waitUntil:"load",timeout:45000});
        const link=page.getByRole("navigation",{name:"Next step"}).getByRole("link",{name:step.label});
        assert.equal(await link.getAttribute("href"),step.href);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+" overflow "+size);
        await link.press("Enter");
        await page.waitForURL("http://localhost"+step.href);
        await page.locator("h1").waitFor();
        console.log("PASS",size,path,"to",step.href);
      }
    }
    assert.equal(errors.length,0,errors.join("\n"));
  } finally {await browser.close();}
})().catch(e=>{ console.error(e); process.exitCode=1; });
