import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { PublicHeader } from "@/components/public-header";
import { Footer } from "@/components/Footer";
import { useSEO } from "@/hooks/use-seo";
import { publicDemo, publicDemoForecast } from "@shared/public-demo";
import { defaults, economics } from "@shared/economics";
import { parseSpec, report } from "@shared/operation-preview";
import { sandboxArguments } from "@/lib/test-arguments";

// Only fixed event names. No visitor inputs, URLs, manifest contents or amounts.
function measure(event: "terms_inspected" | "simulation_completed" | "manifest_exported" | "pricing_edited") {
  (window as Window & {paygateToolEvent?:(name:string)=>void}).paygateToolEvent?.(event);
}
const tools = [
  ["x402-validator","x402 endpoint validator","Inspect public payment terms with a single GET request. No wallet or payment is required."],
  ["x402-payment-simulator","x402 payment simulator","Step through a synthetic weather purchase and recover its receipt. Everything runs in this browser."],
  ["openapi-to-x402","OpenAPI to x402 converter","Preview supported operations and export a testnet draft. Your document stays in this tab."],
  ["x402-pricing-calculator","API pricing calculator","Estimate monthly seller and platform contributions in USD. All inputs are hypothetical."],
];
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal";
const button = "rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50";
const output = "whitespace-pre-wrap break-all rounded-xl bg-slate-950 p-5 text-sm leading-relaxed text-slate-100";
const pretty = (v: unknown) => JSON.stringify(v, null, 2);

function Validator() {
  const [url, change] = useState("https://paygate402.com/x402/tools/" + publicDemo.id);
  const [approved, setApproved] = useState(false);
  const [result, show] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="space-y-5" onSubmit={async e => {
    e.preventDefault();
    setBusy(true);
    show("");
    try {
      const response = await fetch("/api/public/inspect", { method: "POST", credentials: "omit",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, authorized: approved }) });
      const data = await response.json();
      if (response.ok) measure("terms_inspected");
      show(response.ok ? pretty(data) : data.error || "Inspection unavailable");
    } catch { show("Could not reach the validator. Try again later."); }
    finally { setBusy(false); }
  }}>
    <label className="block font-medium">Public HTTPS URL<input className={field} type="url" required value={url} disabled={busy}
      onChange={e => { change(e.target.value); setApproved(false); show(""); }} /></label>
    <label className="block"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} /> I have permission to inspect this URL. It contains no secrets and GET is safe.</label>
    <button className={button} disabled={!approved || busy}>{busy ? "Inspecting…" : "Inspect endpoint"}</button>
    <p className="text-sm text-slate-600">Checks the first exact EVM offer. A metadata response alone cannot confirm payment or delivery.</p>
    {result && <pre role="status" className={output}>{result}</pre>}
  </form>;
}

function Simulator() {
  const [stage, advance] = useState(0);
  const receipt = { id: "sample-only", asset: "test USDC", amount: "20000", simulated: true };
  const result = publicDemoForecast("Sofia", 2);
  const steps = [
    ["Request", publicDemo.input], ["402 Payment Required", { scheme: "exact", network: "eip155:84532", price: "0.02 test USDC" }],
    ["Simulated authorization", { approved: true }], ["Verification", { valid: true, settled: false }],
    ["Settlement", { settled: true, delivered: false }], ["Delivery", result], ["Receipt", receipt],
    ["Connection lost", { recover: "sample-only" }], ["Recovered without another payment", { receipt, result }],
  ] as const;
  return <div className="space-y-5" aria-live="polite">
    <h2 className="text-xl font-semibold">{stage + 1} of {steps.length} · {steps[stage][0]}</h2>
    <pre className={output}>{pretty(steps[stage][1])}</pre>
    <button className={button} onClick={() => { if (stage === steps.length-2) measure("simulation_completed"); advance((stage+1)%steps.length); }}>{stage === 1 ? "Simulate approval" :
      stage === 7 ? "Recover purchase" : stage === 8 ? "Start over" : "Next step"}</button>
    <a className="ml-4 underline" href={publicDemo.guidePath}>Try Base Sepolia</a>
  </div>;
}

const example = `openapi: 3.1.0
servers:
  - url: https://api.example.com
paths:
  /stock/{sku}:
    get:
      operationId: stock_lookup
      summary: Find stock for a sample SKU
      parameters:
        - in: path
          name: sku
          required: true
          schema: { type: string }`;
function Converter() {
  const [source, change] = useState(example);
  const [selection, select] = useState(0);
  const preview = useMemo(() => {
    try { return { rows: report(parseSpec(source)), error: "" }; }
    catch (e) { return { rows: [], error: (e as Error).message }; }
  }, [source]);
  const row = preview.rows[selection];
  const manifest = row?.config && { environment: "testnet", config: { ...row.config, price: "0.01" },
    payoutEnv: "PAYGATE_PAYOUT", ...(row.security ? { bearerEnv: "UPSTREAM_TOKEN" } : {}), input: sandboxArguments(row.config.inputSchema) };
  return <div className="space-y-4">
    <label className="block font-medium">OpenAPI 3 JSON or YAML without credentials
      <textarea className={field+" font-mono text-sm"} maxLength={120000} rows={10} value={source}
        onChange={e => { change(e.target.value); select(0); }} /></label>
    {preview.error ? <p role="alert">{preview.error}</p> : <label className="block font-medium">Operation
      <select className={field} value={selection} onChange={e => select(Number(e.target.value))}>
        {preview.rows.map((r,i) => <option key={r.name} value={i}>{r.name} · {r.reason || "Preview available"}</option>)}</select></label>}
    {row?.reason && <p role="alert">{row.reason}</p>}
    {manifest && <><p>Base Sepolia · 0.01 test USDC per call. Check the suggested inputs, upstream authentication and price before creating a draft.</p>
      <button className={button+" inline-block"} onClick={() => {
        const file = URL.createObjectURL(new Blob([pretty(manifest)], { type: "application/json" }));
        const link = document.createElement("a");
        link.download = "paygate.json";
        link.href = file;
        link.click();
        setTimeout(() => URL.revokeObjectURL(file), 1000);
        measure("manifest_exported");
      }}>Download draft manifest</button>
      <pre className={output}>{pretty(manifest)}</pre></>}
  </div>;
}

const labels = {
  price: "Price per delivery", calls: "Monthly attempts", upstream: "Upstream per success", infrastructure: "Infrastructure per attempt",
  facilitator: "Facilitator per attempt", feePercent: "Platform fee (%)", fixedFee: "Fixed fee per delivery",
  subscription: "Subscription per month", failurePercent: "Failure rate (%)", failedCost: "Upstream per failure",
  monitoring: "Monthly monitoring", support: "Monthly support", refunds: "Monthly seller refunds",
};
function Calculator() {
  const [inputs, change] = useState(defaults);
  const [edited, setEdited] = useState(false);
  let totals;
  try { totals = economics(inputs); }
  catch (error) { totals = { "Check inputs": (error as Error).message }; }
  return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2">
    {(Object.keys(labels) as (keyof typeof labels)[]).map(key => <label key={key} className="text-sm font-medium">{labels[key]}
      <input className={field} inputMode="decimal" value={inputs[key]} onChange={e => {
        if (!edited) { measure("pricing_edited"); setEdited(true); }
        change({ ...inputs, [key]: e.target.value });
      }} /></label>)}
    </div><dl className="rounded-xl bg-slate-950 p-5 text-white" aria-live="polite">
      {Object.entries(totals).map(([label,value]) => <div key={label} className="flex flex-wrap justify-between gap-2 py-1">
        <dt>{label}</dt><dd className="break-all font-mono">{value}</dd></div>)}</dl>
    <p className="text-sm text-slate-600">Only successful deliveries are billable in this model. Include AI and browser costs in upstream costs. Adjust the facilitator input for free allowances or paid settlement. Platform fees are illustrative.</p></div>;
}

export default function DeveloperTools() {
  const [path] = useLocation();
  const current = Math.max(0, tools.findIndex(([slug]) => path === "/tools/" + slug));
  const [slug, title, description] = tools[current];
  useSEO({ title, description, path: "/tools/" + slug });
  const Content = [Validator, Simulator, Converter, Calculator][current];
  return <div className="min-h-screen bg-slate-50 text-slate-950"><PublicHeader />
    <main className="mx-auto max-w-4xl space-y-7 px-4 py-10 sm:px-8 sm:py-16">
      <nav aria-label="Developer tools" className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
        {tools.map(([key], i) => <a key={key} className="text-blue-700 aria-[current=page]:underline" aria-current={key === slug ? "page" : undefined}
          href={"/tools/"+key}>{["Validator","Simulator","OpenAPI converter","Pricing calculator"][i]}</a>)}</nav>
      <header><h1 className="text-4xl font-semibold tracking-tight">{title}</h1><p className="mt-3 text-lg text-slate-600">{description}</p></header>
      <section className="min-w-0 rounded-2xl border bg-white p-5 shadow-sm sm:p-8"><Content /></section>
      <a href="/docs/seller/dashboard" className="inline-block font-semibold text-blue-700 underline">Connect an API to PayGate402</a>
    </main><Footer /></div>;
}
