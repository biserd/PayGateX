import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Copy, Play } from "lucide-react";
import { defaults, economics } from "@shared/economics";
import { money } from "@shared/paygate";
import { publicDemo, publicDemoForecast } from "@shared/public-demo";
import { estimateUrl, rememberPrice, sharedEstimate } from "@/lib/price-handoff";
import { measure, trackSetup } from "@/lib/public-analytics";
import { useAuth } from "@/hooks/use-auth";

const presets = [
  ["Side project", defaults],
  ["AI inference", { ...defaults, price: "0.05", calls: "5000", upstream: "0.03", failedCost: "0.01" }],
  ["Weather", { ...defaults, price: "0.002", calls: "25000", upstream: "0.0005", failedCost: "0" }],
  ["Market data", { ...defaults, price: "0.01", calls: "10000", upstream: "0.003", failedCost: "0", subscription: "25" }],
] as const;
type Values = typeof defaults;
type Key = keyof Values;
const labels: Record<Key,string> = {
  price: "Price per call", calls: "Monthly attempts", upstream: "Cost per success", failurePercent: "Failure rate",
  failedCost: "Cost per failure", feePercent: "Platform fee", fixedFee: "Fee per delivery",
  subscription: "Monthly platform fee", refunds: "Monthly refunds", infrastructure: "Infrastructure per attempt",
  facilitator: "Facilitator per attempt", monitoring: "Monthly monitoring", support: "Monthly support",
};
const basic: Key[] = ["price","calls","upstream","failurePercent"];
const advanced: Key[] = ["failedCost","feePercent","fixedFee","subscription","refunds"];
const platform: Key[] = ["infrastructure","facilitator","monitoring","support"];
const count = (n:string) => BigInt(n).toLocaleString("en-US");
function dollars(n:string) {
  if (n === "Unavailable") return n;
  const [whole, fraction=""] = n.replace("-","").split(".");
  return (n.startsWith("-") ? "−" : "") + "$" + count(whole) + "." + fraction.padEnd(2,"0");
}

function Sample({price}: {price:string}) {
  const { user } = useAuth();
  const [state, set] = useState<"ready"|"pending"|"ok"|"error">("ready");
  const [blocked, warn] = useState(false);
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);
  async function run() {
    if (state === "pending") return;
    set("pending");
    measure("sample_started");
    const abort = controller.current = new AbortController();
    const timer = setTimeout(() => abort.abort(), 20000);
    try {
      // Only the fixed public fixture. No price, wallet, seller credentials or caller URL.
      const response = await fetch(publicDemo.upstreamPath + "?city=Sofia&days=2", {
        signal:abort.signal, credentials:"omit", redirect:"error", cache:"no-store",
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!result.synthetic || result.city !== "Sofia" ||
          JSON.stringify(result.forecast) !== JSON.stringify(publicDemoForecast("Sofia",2)?.forecast)) throw Error();
      set("ok");
      measure("sample_completed");
    } catch {
      set("error");
      measure("sample_failed");
    } finally { clearTimeout(timer); }
  }
  const primary = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-3 font-semibold text-white hover:bg-blue-500 disabled:opacity-60";
  return <div className="mt-5 space-y-3">
    <div role="status">
      {state === "ok" && <div className="space-y-1 rounded-xl bg-white/10 p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold text-emerald-200"><CheckCircle2 size={17}/>Sample returned HTTP 200</p>
        <p>Sofia · {publicDemoForecast("Sofia",2)?.forecast.join(" / ")} · Synthetic data</p>
        <p>At your price, one delivery would cost {price} test USDC. No payment was made.</p>
      </div>}
      {state === "error" && <p className="text-sm text-amber-200">The forecast was unavailable. Retry or continue with your own API.</p>}
    </div>
    {state !== "ok" && <button disabled={state==="pending"} className={primary} onClick={run}>
      <Play size={16}/>{state==="pending" ? "Calling the sample…" : state==="error" ? "Retry sample call" : "Run a free sample call"}
    </button>}
    {state==="ready" && <p className="text-sm leading-5 text-slate-300">Try a synthetic forecast at your price. No sign-in, wallet or payment.</p>}
    <button className={state==="ok" ? primary : "inline-flex items-center gap-2 py-2 text-sm font-semibold text-blue-200 underline underline-offset-4"}
      onClick={async()=>{
        if (!rememberPrice(price) && !blocked) { warn(true); return; }
        await trackSetup();
        location.assign(user ? "/dashboard" : "/auth");
      }}>
      {blocked ? "Continue without saving price" : "Use this price with my API"} <ArrowRight size={16}/>
    </button>
    {blocked && <p role="alert" className="text-sm">Storage is disabled. Enter {price} test USDC in the Dashboard.</p>}
    {state==="ok" && <p className="text-sm text-slate-300">{user ? "Open the Dashboard" : "Sign in on this browser"} to start a new Base Sepolia draft. You choose when to test and publish.</p>}
  </div>;
}

export function PricingCalculator() {
  const [inputs, change] = useState<Values>(defaults);
  const [preset, select] = useState<string>("Side project");
  const [sharing, share] = useState("");
  useEffect(() => {
    if (sharedEstimate) { change(sharedEstimate); select("Shared estimate"); }
    if (sharedEstimate === null) share("Invalid estimate link. Showing the side project example.");
  }, []);
  let totals: ReturnType<typeof economics> | undefined;
  let error = "";
  try { totals = economics(inputs); } catch (e) { error = (e as Error).message; }
  const gross = totals?.["Gross seller volume"] ?? "0";
  const net = totals?.["Seller contribution"] ?? "0";
  const floor = totals?.["Seller break-even price"] ?? "Unavailable";
  const high = Math.max(Number(inputs.price),Number(floor));
  function field(key:Key) {
    const suffix = key.endsWith("Percent") ? "%" : key==="calls" ? "" : "$";
    return <label key={key} className="min-w-0 text-sm font-medium text-slate-700">{labels[key]}
      <span className="mt-1.5 flex items-center rounded-lg border border-slate-300 bg-white px-3 focus-within:ring-2 focus-within:ring-blue-600">
        {suffix === "$" && <span aria-hidden className="text-slate-500">$</span>}
        <input className="min-w-0 w-full bg-transparent px-1 py-2.5 text-base tabular-nums text-slate-950 outline-none" inputMode={key==="calls"?"numeric":"decimal"}
          aria-label={labels[key]+(suffix==="$"?" in USD":suffix==="%"?" in percent":"")} value={inputs[key]} maxLength={17}
          onChange={e=>{change({...inputs,[key]:e.target.value}); select("Custom"); share(""); measure("pricing_edited");}} />
        {suffix === "%" && <span aria-hidden className="text-slate-500">%</span>}
      </span></label>;
  }
  const validPrice = money.safeParse(inputs.price).success;
  return <>
    <div className="grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]">
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Your API costs</h2>
          <span className="text-xs font-medium text-slate-500">USD · Illustrative estimates</span>
        </div>
        <div role="group" aria-label="Example costs" className="my-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {presets.map(([name,values])=><button key={name} aria-pressed={preset===name}
            className="rounded-full border border-slate-200 px-3 py-2 text-sm font-medium hover:border-blue-500 aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:text-blue-800"
            onClick={()=>{select(name);change(values);share("");measure("pricing_edited");}}>{name}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-4">{basic.map(field)}</div>
        {totals && <a href="#estimate" className="mt-4 flex min-h-11 items-center justify-between gap-2 rounded-lg bg-blue-50 px-3 text-sm font-semibold text-blue-800 lg:hidden"><span className="break-all">{dollars(net)} / month</span><span className="shrink-0">See results ↓</span></a>}
        <details className="mt-5 border-t py-3 text-sm">
          <summary className="cursor-pointer py-1 font-semibold text-blue-700">Fees, failures and refunds</summary>
          <div className="mt-4 grid grid-cols-2 gap-4">{advanced.map(field)}</div>
          <p className="mt-3 text-slate-600">Only deliveries earn revenue in this model. Set the cost per failure separately from the cost per success.</p>
        </details>
        <details className="border-y py-3 text-sm">
          <summary className="cursor-pointer py-1 font-semibold text-blue-700">Platform operating costs</summary>
          <p className="mt-3 text-slate-600">These affect the platform’s balance separately from your API earnings.</p>
          <div className="mt-3 grid grid-cols-2 gap-4">{platform.map(field)}</div>
          {totals && <dl className="mt-4">{(["Platform revenue","Platform costs","Platform contribution"] as const).map(k=>
            <div key={k} className="flex flex-wrap justify-between gap-1"><dt>{k}</dt><dd>{dollars(totals![k])}</dd></div>)}</dl>}
        </details>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <button disabled={!totals} className="inline-flex items-center gap-2 py-2 text-sm font-semibold text-blue-700 disabled:opacity-50" onClick={async()=>{
            try { await navigator.clipboard.writeText(estimateUrl(inputs)); share("Estimate link copied."); measure("estimate_shared"); }
            catch { share("Clipboard unavailable. Allow clipboard access to copy the link."); }
          }}><Copy size={15}/>Copy estimate link</button>
          <span>Includes all numbers entered.</span>
        </div>
        {sharing && <p role="status" className="text-sm">{sharing}</p>}
      </section>
      <section id="estimate" className="min-w-0 scroll-mt-24 rounded-2xl bg-[#0e1728] p-5 text-white shadow-lg sm:p-7">
        <div aria-live="polite" className="break-words tabular-nums">
          {!totals ? <div role="alert"><h2 className="text-xl font-semibold">Check inputs</h2><p className="mt-2">{error}</p></div> : <>
            <h2 className="text-sm font-medium text-slate-300">Monthly earnings after modeled costs</h2>
            <p className="mt-1 text-4xl font-semibold tracking-tight sm:text-[42px]">{dollars(net)}</p>
            <p className="mt-2 text-sm text-slate-300">{count(totals["Expected deliveries"])} deliveries · {dollars(gross)} gross revenue</p>
            <div className="mt-5 space-y-3 border-y border-slate-700 py-5 text-sm">
              {([["Your price",inputs.price],["Break-even per call",floor]] as const).map(([label,value])=>
                <div key={label}><div className="flex flex-wrap justify-between gap-1"><span>{label}</span><strong>{dollars(value)}</strong></div>
                  {Number.isFinite(high) && <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700">
                    <div className={"h-full rounded-full "+(label==="Your price"?"bg-blue-400":"bg-teal-300")} style={{width:(high?100*Number(value)/high:0)+"%"}}/>
                  </div>}
                </div>)}
              <p className="text-slate-300">{floor==="Unavailable" ? "Check the failure rate and fee percentage. This model has no break-even price."
                : Number(net)<0 ? "Below break-even. Raise your price or reduce costs."
                : dollars(totals["Seller contribution per delivery"])+" left per successful call."}</p>
            </div>
          </>}
        </div>
        {totals && (validPrice ? <Sample key={inputs.price} price={inputs.price}/> :
          <p className="mt-4 text-amber-200">To test a price, enter a positive amount with up to nine digits before the decimal and six after.</p>)}
      </section>
    </div>
    <section className="max-w-3xl space-y-3 py-4 leading-7 text-slate-700">
      <h2 className="text-2xl font-semibold tracking-tight text-slate-950">What pricing model should I test for a side-project API?</h2>
      <p>Start with a price per successful call when usage varies. At $0.02 per call, 1,000 attempts with a 2% failure rate produce 980 deliveries and $19.60 in gross revenue. At $0.005 per attempt, that leaves $14.60 before other fees.</p>
      <p>A $20 monthly plan earns the same gross revenue as 1,000 paid calls at $0.02. Use a subscription when usage is predictable, or offer prepaid credits when customers need a spending limit.</p>
      <p>PayGate402 tests per-call payments on Base Sepolia. Settlement happens before delivery, so failed requests may need manual review. <a className="font-medium text-blue-700 underline" href="/docs/seller/costs">See how to model costs and failures</a>.</p>
    </section>
  </>;
}
