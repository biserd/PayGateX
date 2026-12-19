import { pendingPrice, forgetPrice } from "@/lib/price-handoff";
import { publicDemo, publicDemoSchema } from "@shared/public-demo";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SellerLayout } from "@/components/seller-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { object, parseSpec, report } from "@shared/operation-preview";
import { sandboxArguments } from "@/lib/test-arguments";
import type { Activity, OperationInput, SellerOperation, UpstreamAuth } from "@shared/paygate";

const api = "/api/seller/v1/operations";
const pretty = (x: unknown) => JSON.stringify(x, null, 2);
const empty: OperationInput = {
  name: "", description: "", url: "", method: "GET",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  mappings: [], price: "0.01", payTo: "",
};
const selectClass = "w-full rounded-md border bg-white p-2 text-sm";
type SandboxResult = { ok: boolean; upstreamStatus: number; result?: unknown };

// Keep the server authoritative for the full schema. Catch common editing
// mistakes before asking for permission to send a real upstream request.
function readSample(text: string, schema: OperationInput["inputSchema"]) {
  let input: unknown;
  try { input = JSON.parse(text); }
  catch { return { error: "Check the JSON syntax. Use double quotes and remove trailing commas." }; }
  if (!object(input)) return { error: "Enter a JSON object enclosed in braces." };
  const missing = schema.required?.filter(name => !Object.hasOwn(input, name));
  if (missing?.length) return { error: `Add the required ${missing.length === 1 ? "field" : "fields"} ${missing.join(", ")}.` };
  if (Object.keys(input).some(name => !Object.hasOwn(schema.properties, name))) {
    return { error: "Remove fields that are missing from the saved input schema." };
  }
  return { input };
}
async function send<T>(method: string, path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.fields?.length
    ? result.fields.map((f: { path: string; message: string }) => f.path + ": " + f.message).join("; ")
    : result.error || `Request failed (${response.status})`);
  return result;
}
const formatUsdc = (atomic: string) => {
  const s = atomic.padStart(7, "0");
  const cents = s.slice(-6).replace(/0+$/, "");
  return s.slice(0, -6) + (cents ? "." + cents : "");
};
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm font-medium"><span>{label}</span>{children}</label>;
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-4 rounded-xl border bg-white p-5 shadow-sm"><h2 className="font-semibold">{title}</h2>{children}</section>;
}

export default function PaidTools() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [selected, select] = useState<SellerOperation>();
  const [estimate, setEstimate] = useState(pendingPrice);
  const [draft, setDraft] = useState<OperationInput>(() => estimate ? { ...empty, price: estimate } : empty);
  function finishEstimate() {
    if (estimate) forgetPrice(estimate);
    setEstimate(undefined);
  }
  const [schema, setSchema] = useState(pretty(empty.inputSchema));
  const [mappings, setMappings] = useState("[]");
  const [authType, setAuthType] = useState<"keep" | UpstreamAuth["type"]>("none");
  const [secret, setSecret] = useState("");
  const [header, setHeader] = useState("X-API-Key");
  const [sample, setSample] = useState("{}");
  const [test, setTest] = useState<SandboxResult>();
  const [sampleError, setSampleError] = useState("");
  const sampleEditor = useRef<HTMLTextAreaElement>(null);
  const operationPicker = useRef<HTMLSelectElement>(null);
  const [choosing, setChoosing] = useState(!estimate);
  const [openapi, setOpenapi] = useState(false);
  const [document, setDocument] = useState("");
  const preview = useMemo(() => {
    if (!document.trim()) return { rows: [] };
    try { return { rows: report(parseSpec(document)) }; }
    catch (error) { return { rows: [], error: (error as Error).message }; }
  }, [document]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(1);

  const operations = useQuery<SellerOperation[]>({ queryKey: [api] });
  const drafts = choosing ? operations.data?.filter(op => op.status === "draft") ?? [] : [];
  const showDrafts = drafts.length > 0;
  const activity = useQuery<Activity>({
    queryKey: [`${api}/${selected?.id}/activity`], enabled: !!selected, refetchInterval: selected ? 5000 : false,
  });
  const discovery = useQuery<{ valid: boolean; submission: string }>({
    queryKey: [api + "/" + selected?.id + "/discovery", String(selected?.revision)],
    queryFn: async ({ queryKey }) => {
      const response = await fetch(String(queryKey[0]));
      if (!response.ok) throw new Error("Review inputs");
      return response.json();
    },
    enabled: !!selected?.connection, retry: false,
  });
  function set<K extends keyof OperationInput>(k: K, v: OperationInput[K]) {
    setDraft(current => ({ ...current, [k]: v }));
  }
  function load(op?: SellerOperation) {
    finishEstimate();
    setOpenapi(false);
    setDocument("");
    setChoosing(false);
    select(op);
    const d: OperationInput = op ? {
      name: op.name, category: op.category, description: op.description, url: op.url, method: op.method, inputSchema: op.inputSchema,
      mappings: op.mappings, price: op.price, payTo: op.payTo, statusUrl: op.statusUrl,
    } : empty;
    setDraft(d);
    setSchema(pretty(d.inputSchema));
    setMappings(pretty(d.mappings));
    setSecret("");
    setAuthType(op?.hasAuth ? "keep" : "none");
    setSample(pretty(sandboxArguments(d.inputSchema)));
    setSampleError("");
    setTest(undefined);
    setError("");
    setStep(op?.tested ? 3 : op ? 2 : 1);
  }
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await fn(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function refresh(op: SellerOperation) {
    select(op);
    await qc.invalidateQueries({ queryKey: [api] });
  }
  function save() {
    return act(async () => {
      const auth: UpstreamAuth | undefined = authType === "keep" ? undefined : authType === "none" ? { type: "none" }
        : authType === "bearer" ? { type: "bearer", value: secret } : { type: "header", header, value: secret };
      const config = { ...draft, statusUrl: draft.statusUrl || undefined, inputSchema: JSON.parse(schema), mappings: JSON.parse(mappings) };
      const payoutChanged = selected && selected.payTo.toLowerCase() !== draft.payTo.toLowerCase();
      if (payoutChanged && !window.confirm("Change the Base Sepolia payout wallet to " + draft.payTo + "?")) return;
      const op = await send<SellerOperation>(selected ? "PUT" : "POST", selected ? `${api}/${selected.id}` : api,
        { config, auth, revision: selected?.revision, confirmPayTo: payoutChanged ? draft.payTo : undefined });
      finishEstimate();
      setSecret("");
      setAuthType(op.hasAuth ? "keep" : "none");
      setTest(undefined);
      setSampleError("");
      if (!selected || pretty(op.inputSchema) !== pretty(selected.inputSchema)) {
        setSample(pretty(sandboxArguments(op.inputSchema)));
      }
      await refresh(op);
      setChoosing(false);
      setStep(2);
    });
  }
  function runSandbox(op: SellerOperation) {
    const parsed = readSample(sample, op.inputSchema);
    if (!parsed.input) {
      setSampleError(parsed.error);
      sampleEditor.current?.focus();
      return;
    }
    if (op.method !== "GET" && !window.confirm("Send this real " + op.method + " request to your upstream?")) return;
    return act(async () => {
      setTest(undefined);
      const result = await send<SandboxResult>("POST", `${api}/${op.id}/test`, { revision: op.revision, input: parsed.input });
      setTest(result);
      if (result.ok) await refresh({ ...op, tested: true });
    });
  }
  function control(action: "publish" | "pause" | "price") {
    if (!selected) return;
    return act(async () => {
      await refresh(await send<SellerOperation>(action === "price" ? "PATCH" : "POST", `${api}/${selected.id}/${action}`, {
        revision: selected.revision, ...(action === "price" ? { price: draft.price } : {}),
      }));
    });
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); toast({ title: "Copied" }); }
    catch { toast({ title: "Could not copy", description: "Select and copy the text directly." }); }
  }

  return <SellerLayout>
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-3xl font-semibold tracking-tight" data-testid="page-title">Paid tools</h1>
          <a href="/docs/seller/dashboard" className="text-sm font-medium text-blue-700 underline underline-offset-4">Dashboard setup guide</a>
        </div>
        {!selected && !showDrafts && <p className="mt-2 text-slate-600">Publish the API you already run as a paid HTTP endpoint and MCP tool.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select ref={operationPicker} aria-label="Select an operation" className={selectClass + " max-w-sm min-w-0"}
          value={showDrafts ? "choose" : selected?.id ?? ""}
          disabled={busy || operations.isLoading} onChange={e => load(operations.data?.find(op => op.id === e.target.value))}>
          {showDrafts && <option value="choose" disabled>Select an operation</option>}
          <option value="">New operation</option>
          {operations.data?.map(op => <option key={op.id} value={op.id}>{op.name} · {op.status}</option>)}
        </select>
        {operations.isError && <span role="alert" className="text-sm text-red-700">Could not load operations.{" "}
          <button className="underline" disabled={busy || operations.isFetching} onClick={() => void operations.refetch()}>Try again</button>
        </span>}
      </div>
      {choosing && operations.isLoading ? <p role="status">Loading operations…</p> : showDrafts ? (
        <section aria-labelledby="continue-draft" className="rounded-xl border bg-white px-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <h2 id="continue-draft" className="text-lg font-semibold">Continue a draft</h2>
            <Button variant="outline" onClick={() => { load(); operationPicker.current?.focus(); }}>New operation</Button>
          </div>
          {drafts.slice(0, 3).map((op, index) => <div key={op.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-4">
            <div className="min-w-0">
              <p className="break-all font-mono text-sm font-semibold">{op.name}</p>
              <p className="mt-1 text-sm text-slate-600">{op.method} · {op.tested ? "Sandbox passed" : "Sandbox test needed"}</p>
            </div>
            <Button variant="outline" className={`h-11 w-full sm:w-auto ${index === 0
              ? "border-blue-700 bg-blue-700 text-white hover:bg-blue-800 hover:text-white"
              : "border-blue-200 text-blue-800 hover:bg-blue-50 hover:text-blue-900"}`}
              onClick={() => { load(op); operationPicker.current?.focus(); }}>
              {op.tested ? "Review publication" : "Review sandbox inputs"}<span className="sr-only"> for {op.name}</span>
            </Button>
          </div>)}
          {drafts.length > 3 && <p className="border-t py-3 text-sm text-slate-600">Use the operation menu above to see all {drafts.length} drafts.</p>}
        </section>
      ) : <>
      {estimate && !selected && <section className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
        <h2 className="font-semibold">New draft · {draft.price} test USDC per call</h2>
        <p>Your calculator price is editable below. Connect your endpoint or use the synthetic forecast. Enter your own Base Sepolia wallet to save.</p>
        <div className="flex flex-wrap items-center gap-4">
          {!draft.name && !draft.url && !document && !secret && <button className="font-semibold text-blue-800 underline" onClick={()=>{
            const demo: OperationInput = {
              ...empty, price: draft.price, name: "my_forecast", description: publicDemo.description, category: "Weather",
              url: "https://paygate402.com" + publicDemo.upstreamPath, inputSchema: publicDemoSchema,
              mappings: [{ input:"city", in:"query", name:"city" }, { input:"days", in:"query", name:"days" }],
              payTo: draft.payTo,
            };
            setDraft(demo);
            setOpenapi(false);
            setSchema(pretty(demo.inputSchema));
            setMappings(pretty(demo.mappings));
            setAuthType("none");
            setSecret("");
          }}>Fill with sample forecast</button>}
          <button className="underline" onClick={()=>{ load(); setChoosing(true); }}>Discard and return to Dashboard</button>
        </div>
      </section>}
      <nav aria-label="Setup steps" className="flex flex-wrap gap-2">
        {[["Connect and price", 1], ["Run a sandbox call", 2], ["Publish and monitor", 3]].map(([label, n]) =>
          <Button key={n} aria-current={step === n ? "step" : undefined} variant="outline"
            className={step === n ? "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-50 hover:text-blue-800" : undefined}
            disabled={busy || (n !== 1 && !selected)}
            onClick={() => setStep(Number(n))}>{n}. {label}</Button>)}
      </nav>
      {error && step !== 2 && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {step === 1 && <div onChangeCapture={() => setChoosing(false)}><Panel title="1. Connect and price your API">
        <div className="flex gap-2">
          <Button variant={openapi ? "outline" : "secondary"} onClick={() => setOpenapi(false)}>Enter manually</Button>
          <Button variant={openapi ? "secondary" : "outline"} onClick={() => setOpenapi(true)}>Import OpenAPI</Button>
        </div>
        {openapi && <div className="space-y-3 rounded-lg bg-slate-50 p-3">
          <Field label="OpenAPI 3 JSON or YAML"><Textarea rows={6} maxLength={120000} value={document} onChange={e => setDocument(e.target.value)} /></Field>
          {preview.error && <p role="alert">{preview.error}</p>}
          {preview.rows.map(row => <div key={row.name} className="space-y-2 break-words">
            <strong>{row.name}</strong> {row.reason || (row.security ? "Configure upstream authentication below." : "")}
            {row.config && <Button variant="outline" onClick={() => {
              if (!row.config) return;
              setDraft({ ...empty, ...row.config, price: draft.price, payTo: draft.payTo });
              setSchema(pretty(row.config.inputSchema));
              setMappings(pretty(row.config.mappings));
              setAuthType("none");
              setSecret("");
              setOpenapi(false);
            }}>Use this operation</Button>}
          </div>)}
        </div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tool name"><Input value={draft.name} onChange={e => set("name", e.target.value)} placeholder="weather_forecast" /></Field>
          <Field label="Upstream method"><select className={selectClass} value={draft.method} onChange={e => set("method", e.target.value as OperationInput["method"])}>
            {["GET", "POST", "PUT", "PATCH", "DELETE"].map(m => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Upstream URL"><Input value={draft.url} onChange={e => set("url", e.target.value)} placeholder="https://api.example.com/forecast" /></Field>
          <Field label="Outcome status URL (optional)"><Input value={draft.statusUrl ?? ""} onChange={e => set("statusUrl", e.target.value)} placeholder="https://api.example.com/call-status" /></Field>
        </div>
        <Field label="Directory category"><select className={selectClass} value={draft.category ?? "Other"} onChange={e => set("category",e.target.value as OperationInput["category"])}>
          {["Other","Data","AI","Developer tools","Weather"].map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Buyer-facing description"><Textarea value={draft.description} onChange={e => set("description", e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Typed inputs (JSON Schema)"><Textarea className="font-mono" rows={7} value={schema} onChange={e => setSchema(e.target.value)} /></Field>
          <Field label="Input mappings (JSON)"><Textarea className="font-mono" rows={7} value={mappings} onChange={e => setMappings(e.target.value)} />
            <span className="block text-xs text-slate-600">Example: {pretty([{ input: "city", in: "query", name: "q" }]).replace(/\s+/g, " ")}</span></Field>
          <Field label="Upstream authentication"><select className={selectClass} value={authType} onChange={e => { setAuthType(e.target.value as typeof authType); setSecret(""); }}>
            {selected?.hasAuth && <option value="keep">Keep saved credential</option>}
            <option value="none">None</option><option value="bearer">Bearer token</option><option value="header">API key header</option>
          </select></Field>
          {authType === "header" && <Field label="Header name"><Input value={header} onChange={e => setHeader(e.target.value)} /></Field>}
          {(authType === "header" || authType === "bearer") && <Field label="Credential value"><Input type="password" autoComplete="new-password" value={secret} onChange={e => setSecret(e.target.value)} /></Field>}
          <Field label="Price per call (USDC)"><Input inputMode="decimal" value={draft.price} onChange={e => set("price", e.target.value)} /></Field>
          <Field label="Payout wallet (Base Sepolia)"><Input value={draft.payTo} onChange={e => set("payTo", e.target.value)} placeholder="0x…" /></Field>
        </div>
        <Button disabled={busy} onClick={() => void save()}>Save draft</Button>
        {selected?.status === "published" && <p className="text-sm text-slate-600">Saving a new configuration unpublishes this operation until the new configuration passes a sandbox call.</p>}
      </Panel></div>}
      {step === 2 && selected && <Panel title="2. Test the upstream">
        <p className="text-sm text-slate-600">Review the sample inputs. The sandbox sends a real request to your API without payment.</p>
        <p className="break-all font-mono text-sm">{selected.method} {selected.url}</p>
        {selected.method !== "GET" && <p role="alert" className="font-semibold text-amber-900">This request may change or delete upstream data. Use an isolated test endpoint.</p>}
        <Field label="Sample arguments (JSON)"><Textarea ref={sampleEditor} className="font-mono" rows={5} value={sample}
          readOnly={busy} spellCheck={false} aria-invalid={!!sampleError} aria-describedby={sampleError ? "sample-error" : undefined}
          onChange={e => { setSample(e.target.value); setSampleError(""); setTest(undefined); }} /></Field>
        {sampleError && <p id="sample-error" role="alert" className="break-words text-sm text-red-800">{sampleError}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-blue-700">View saved input schema</summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-slate-100 p-3 text-xs">{pretty(selected.inputSchema)}</pre>
        </details>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} variant={selected.tested ? "outline" : "default"}
            className={selected.tested ? "h-11" : "h-11 bg-blue-700 hover:bg-blue-800"} onClick={() => void runSandbox(selected)}>
            {busy ? "Running sandbox call…" : "Run sandbox call"}
          </Button>
          {selected.tested && <Button disabled={busy} className="h-11 bg-blue-700 hover:bg-blue-800" onClick={() => setStep(3)}>Continue to publish</Button>}
        </div>
        {test && (test.ok ? <div className="space-y-2">
          <p role="status" className="font-medium text-emerald-800">Sandbox passed · HTTP {test.upstreamStatus}</p>
          <pre className="max-h-56 overflow-auto rounded-lg bg-slate-100 p-3 text-xs">{pretty(test.result)}</pre>
        </div> : <p role="alert" className="text-sm text-red-800">
          Your API returned HTTP {test.upstreamStatus}. {test.upstreamStatus === 401 || test.upstreamStatus === 403
            ? "Check upstream authentication in step 1." : "Check the sample inputs and your upstream logs before retrying."}
        </p>)}
      </Panel>}
      {step === 3 && selected && <>
        <Panel title="3. Publish and connect">
          <p className="text-sm text-slate-600">Status: <strong>{selected.status}</strong> · {selected.price} USDC per call</p>
          <p className="break-words text-sm">Base Sepolia · {selected.tested ? "Sandbox passed" : "Sandbox required"} · Publishing lists the name, description, inputs and price publicly.</p>
          {selected.status === "published"
            ? <Button disabled={busy} variant="outline" onClick={() => void control("pause")}>Pause tool</Button>
            : <Button disabled={busy || !selected.tested} onClick={() => void control("publish")}>Publish tool</Button>}
          {selected.connection && <div className="space-y-3">
            <p>Base Sepolia directory · Published</p>
            <p>Bazaar · {discovery.isLoading ? "Checking metadata…" : discovery.data?.valid ? "Metadata valid, awaiting submission approval" : "Review the sample input and schema"}</p>
            <a className="block text-blue-700 underline" href={"/services/" + selected.id}>Review your public listing</a>
            <a className="block text-blue-700 underline" href="/docs/seller/buyer-payments">Make your first test payment</a>
            {([["HTTP endpoint (POST)", selected.connection.http], ["MCP server and tool", pretty({
              url: selected.connection.mcp, tool: selected.connection.tool,
            })]] as const).map(([label, value]) => <div key={label}>
              <div className="flex items-center justify-between"><span className="text-sm font-medium">{label}</span>
                <Button variant="ghost" size="sm" onClick={() => void copy(value)}>Copy</Button></div>
              <pre className="overflow-auto rounded-md bg-slate-100 p-3 text-xs">{value}</pre>
            </div>)}
          </div>}
          <div className="flex flex-wrap items-end gap-2">
            <Field label="New price (USDC)"><Input inputMode="decimal" value={draft.price} onChange={e => set("price", e.target.value)} /></Field>
            <Button variant="outline" disabled={busy} onClick={() => void control("price")}>Update price</Button>
          </div>
        </Panel>
        <Panel title="Recent activity">
          {activity.isError ? <p>Could not load activity.</p> : !activity.data ? <p>Loading activity…</p> : <>
            <p className="text-sm text-slate-600">{activity.data.settled} settlements · {activity.data.delivered} deliveries · {formatUsdc(activity.data.revenueAtomic)} test USDC · {activity.data.unresolved} pending review · {activity.data.failures} failed or unknown</p>
            {activity.data.recent.length ? <div className="overflow-x-auto">
              <table className="w-full text-left text-sm"><thead><tr><th>Time</th><th>Purchase</th><th>State</th><th>Settled</th><th>Upstream</th></tr></thead>
                <tbody>{activity.data.recent.map(row => <tr key={row.id} className="border-t">
                  <td className="py-2">{new Date(row.createdAt).toLocaleString()}</td><td title={row.id}>{row.id.slice(0, 8)}</td>
                  <td>{row.state.replace(/_/g, " ")}</td><td>{row.amount ? formatUsdc(row.amount) + " USDC" : "—"}</td><td>{row.upstreamStatus ?? "—"}</td>
                </tr>)}</tbody></table>
            </div> : <p className="text-sm text-slate-600">Paid attempts will appear here.</p>}
          </>}
        </Panel>
      </>}
      </>}
    </div>
  </SellerLayout>;
}
