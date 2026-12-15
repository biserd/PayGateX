const {chromium}=require("node:module").createRequire(require("node:path").resolve("dist/browser/package.json"))("playwright-core");
const {spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const cwd=require("node:path").resolve(__dirname,"..");
const port="49361";
// Only the disposable local demo writes its own sign-in link to the child pipe. Never print it.
const origin="http://127.0.0.1:"+port;
const child=spawn(process.execPath,["--import","tsx","scripts/paygate-demo.ts","--d1","--serve"],{cwd,env:{...process.env,PORT:port},windowsHide:true,stdio:["ignore","pipe","pipe"]});
let lines="";
child.stdout.on("data",d=>{lines+=d});
child.stderr.resume();
const until=async (r,n=1100)=>{while(n--){if(child.exitCode!==null)throw Error("Demo exited "+child.exitCode);const ret=lines.match(r);if(ret)return ret;await new Promise(f=>setTimeout(f,100))}throw Error("Timeout waiting for sandbox")};
(async()=>{
  let browser,page;
  try{
    await until(/Console: /);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
    page=await browser.newPage({viewport:{width:390,height:844}});
    await page.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    page.setDefaultTimeout(12000);
    const button=name=>page.getByRole("button",{name,exact:true});
    await page.goto(origin+"/auth");
    await page.locator('input[type="email"]').fill("sandbox_seller@example.test");
    await page.locator('input[type="email"]').press("Enter");
    const link=await until(/Local sign-in link for sandbox_seller@example.test: (\S+)/,150);
    await page.goto(link[1]);
    const options=page.locator('select[aria-label="Select an operation"]');
    await options.waitFor();
    await page.waitForFunction(()=>document.querySelectorAll("select[aria-label] option").length>=3);
    console.log("PASS local email request and automatic redemption");
    const label=(await options.locator("option").allTextContents()).find(l=>l.includes("weather_forecast"));
    await options.selectOption({label});
    await button("1. Connect and price").click();
    const endpoint=await page.getByLabel("Upstream URL").inputValue();
    const wallet=await page.getByLabel(/Payout wallet/).inputValue();
    assert(endpoint.startsWith("http://127.0.0.1:"));
    await options.selectOption("");
    await button("Import OpenAPI").click();
    const spec={openapi:"3.1.0",servers:[{url:"https://weather.example.org"}], paths:{"/forecast/{city}":{get:{operationId:"browser_forecast",summary:"Test synthetic forecast",parameters:[{in:"path",name:"city",required:true,schema:{type:"string",enum:["Boston"]}},{in:"query",name:"days",required:true,schema:{type:"integer",minimum:1,maximum:7}}]}}}};
    await page.getByLabel(/OpenAPI 3 JSON/).fill(JSON.stringify(spec));
    await button("Use this operation").click();
    // The public import preview requires HTTPS. Target only the demo server allowlisted by this fixture.
    await page.getByLabel("Upstream URL").fill(endpoint);
    await page.getByLabel(/Payout wallet/).fill(wallet);
    await page.getByLabel(/Price per call/).fill("0.02");
    await button("Save draft").click();
    const sample=page.getByLabel(/Sample arguments/);
    await sample.waitFor();
    const id=await options.inputValue();
    assert(id);
    const mutations=[];
    page.on("request",r=>{
      if(r.method()==="POST" && r.url().startsWith(origin+"/api/seller/v1/operations/")) mutations.push(new URL(r.url()).pathname);
    });
    await page.reload();
    await button("Review sandbox inputs for browser_forecast").press("Enter");
    await sample.waitFor();
    assert.equal(await options.inputValue(),id);
    assert.deepEqual(JSON.parse(await sample.inputValue()),{city:"Boston",days:1});
    for(const [input,message] of [['{',/JSON syntax/],['[]',/JSON object/],['{"city":"Boston"}',/required field days/],
      ['{}',/required fields city, days/],['{"city":"Boston","days":2,"extra":true}',/Remove fields/]]){
      await sample.fill(input);
      await button("Run sandbox call").click();
      await page.getByRole("alert").filter({hasText:message}).waitFor();
      assert.equal(await sample.getAttribute("aria-invalid"),"true");
      assert(await sample.evaluate(el=>el===document.activeElement));
    }
    assert.deepEqual(mutations,[]);
    console.log("PASS saved draft recovery and five input errors without a test request");
    await sample.fill(JSON.stringify({city:"Boston",days:2}));
    await button("Run sandbox call").click();
    await page.getByText("Sandbox passed · HTTP 200").waitFor();
    await button("Continue to publish").click();
    await button("Publish tool").waitFor();
    await page.reload();
    await button("Review publication for browser_forecast").click();
    await button("Publish tool").waitFor();
    assert.equal(await options.inputValue(),id);
    assert.deepEqual(mutations,["/api/seller/v1/operations/"+id+"/test"]);
    console.log("PASS one successful test and publication review after reload without automatic publication");
    await button("Publish tool").click();
    await button("Pause tool").waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"mobile overflow");
    const detail = await page.request.get(origin+"/services/"+id);
    assert.equal(detail.status(),200);
    assert(!(await detail.text()).includes(endpoint));
    console.log("PASS mobile OpenAPI selection, price, draft, sandbox, publish and public detail");
    await page.setViewportSize({width:1280,height:860});
    await page.getByLabel(/New price/).fill("0.04");
    const save=page.waitForResponse(r=>r.url().endsWith("/price"));
    await button("Update price").click();
    assert.equal((await save).status(),200);
    await button("Pause tool").click();
    await button("Publish tool").waitFor();
    assert.equal((await page.request.get(origin+"/services/"+id)).status(),404);
    console.log("PASS desktop update price, pause and public removal");
  }catch(e){
    console.error(e.message.split("\n")[0].replace(/#token=.*/,""));
    process.exitCode=1;
  }finally{if(browser)await browser.close(); child.kill();}
})();
