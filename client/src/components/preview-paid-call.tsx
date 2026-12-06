import { useState } from "react";
import { ArrowRight, Braces, FlaskConical } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { publicDemo, publicDemoForecast, publicDemoSchema, type DemoCity } from "@shared/public-demo";

export function PreviewPaidCall({ connectHref }: { connectHref: string }) {
  const [city, setCity] = useState<DemoCity>("Sofia");
  const [days, setDays] = useState(2);
  const [call, setCall] = useState<{ city: DemoCity; days: number }>();
  const result = call && {
    purchaseId: "sample-purchase",
    state: "succeeded",
    result: publicDemoForecast(call.city, call.days),
    upstreamStatus: 200,
    receipt: { price: publicDemo.price, currency: "USDC", network: "eip155:84532", transaction: "sample-only", success: true },
  };

  return (
    <section id="try-demo" aria-labelledby="demo-heading" className="min-w-0 overflow-hidden scroll-mt-24 rounded-2xl border border-slate-800 bg-[#0e1728] text-slate-100 shadow-xl shadow-slate-900/10">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 px-5 py-4 sm:px-7">
        <h2 id="demo-heading" className="flex items-center gap-2 text-base font-semibold"><Braces size={17} className="text-blue-300" aria-hidden="true" /> Try a sample API call</h2>
        <span className="text-sm font-medium text-blue-200">{publicDemo.price} test USDC per live call</span>
      </div>
      <div className="space-y-4 px-5 py-5 sm:px-7">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-slate-300"><FlaskConical size={16} className="mt-0.5 shrink-0 text-blue-300" aria-hidden="true" /> This simulation uses sample weather data and makes no payment. Hosted payments use Base Sepolia test USDC.</p>
        <form onSubmit={event => { event.preventDefault(); setCall({ city, days }); }} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="space-y-1 text-sm font-medium">City
            <select value={city} onChange={event => { setCity(event.target.value as DemoCity); setCall(undefined); }} className="block min-h-11 w-full rounded-lg border border-slate-600 bg-slate-900 px-2 text-white">
              <option>Sofia</option><option>Lisbon</option>
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium">Forecast days
            <select value={days} onChange={event => { setDays(Number(event.target.value)); setCall(undefined); }} className="block min-h-11 w-full rounded-lg border border-slate-600 bg-slate-900 px-2 text-white">
              <option value={1}>1 day</option><option value={2}>2 days</option>
            </select>
          </label>
          <button className="min-h-11 rounded-lg bg-blue-200 px-3 text-sm font-semibold text-slate-950 hover:bg-blue-100">Run sample</button>
        </form>
        <details className="text-sm text-slate-300">
          <summary className="cursor-pointer py-1">Input schema</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs" tabIndex={0}><code>{JSON.stringify(publicDemoSchema, null, 2)}</code></pre>
        </details>
        <p role="status" className="text-sm text-slate-300">{call ? "Sample response ready." : "Run the sample to see the result and receipt over HTTP or MCP."}</p>
        {result && <Tabs defaultValue="http">
          <TabsList aria-label="Sample response transport" className="bg-slate-800 text-slate-200">
            <TabsTrigger value="http">HTTP</TabsTrigger><TabsTrigger value="mcp">MCP</TabsTrigger>
          </TabsList>
          <TabsContent value="http"><SampleOutput value={result} /></TabsContent>
          <TabsContent value="mcp"><SampleOutput value={{ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result } }} /></TabsContent>
        </Tabs>}
        <div className="flex flex-wrap gap-x-5">
          <a href={publicDemo.guidePath} className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-blue-200 underline underline-offset-4 hover:text-white">Try the live testnet demo <ArrowRight size={16} aria-hidden="true" /></a>
          <a href={connectHref} className="inline-flex min-h-10 items-center text-sm font-semibold text-blue-200 underline underline-offset-4 hover:text-white">Connect your API</a>
        </div>
      </div>
    </section>
  );
}

function SampleOutput({ value }: { value: unknown }) {
  return <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-xs leading-5" tabIndex={0}><code>{JSON.stringify(value, null, 2)}</code></pre>;
}
