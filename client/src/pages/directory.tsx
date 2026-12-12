import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PublicHeader } from "@/components/public-header";
import { Footer } from "@/components/Footer";
import { useSEO } from "@/hooks/use-seo";
import { selectServices, type Service } from "@shared/directory";

const field = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base";
export default function Directory() {
  useSEO({ title: "x402 API and MCP directory", path: "/directory",
    description: "Find published Base Sepolia APIs, compare test USDC prices and inspect typed HTTP and MCP connections." });
  const [filters, setFilters] = useState<Record<string, string>>({});
  const set = (key: string, value: string) => setFilters(old => ({ ...old, [key]: value }));
  const query = useQuery<Service[]>({
    queryKey: ["/api/public/directory"],
    retry: 2, retryDelay: 5000, staleTime: 15000, refetchOnWindowFocus: true,
    initialData: () => {
      const data = typeof document !== "undefined" && document.getElementById("published-services")?.textContent;
      return data ? JSON.parse(data) : undefined;
    },
  });
  const services = query.data ?? [];
  const results = selectServices(services, filters);
  const choices = [
    ["category", "Category", ...Array.from(new Set(services.map(item => item.category)))],
    ["transport", "Connection", "HTTP", "MCP"], ["network", "Network", "Base Sepolia"],
    ["environment", "Environment", "Testnet", "Mainnet"], ["health", "Metadata", "Reachable", "Mismatch", "Unavailable"],
    ["order", "Recently updated", "Checked", "Price"],
  ];
  return <div className="min-h-screen bg-slate-50 text-slate-950"><PublicHeader />
    <main className="mx-auto max-w-5xl space-y-7 px-5 py-12 sm:py-16">
      <header><h1 className="text-4xl font-semibold tracking-tight">API and MCP directory</h1>
        <p className="mt-3 text-slate-600">Inspect a tool for free. Calls use test USDC on Base Sepolia.</p></header>
      <div className="grid gap-3 sm:grid-cols-3">
        <input type="search" className={field + " sm:col-span-2"} placeholder="Search tools and descriptions" aria-label="Search tools"
          value={filters.search ?? ""} onChange={event => set("search", event.target.value)} />
        <input className={field} type="number" min="0" step="0.000001" aria-label="Maximum test USDC" placeholder="Max test USDC per call"
          value={filters.max ?? ""} onChange={event => set("max", event.target.value)} />
        {choices.map(([key, title, ...options]) => <select key={key} aria-label={title} className={field}
          value={filters[key] ?? ""} onChange={event => set(key, event.target.value)}>
          <option value="">{title}</option>{options.map(option => <option key={option}
            value={key === "category" ? option : option.toLowerCase().replace(" ", "-")}>{option}</option>)}</select>)}
      </div>
      <section aria-live="polite" className="space-y-4">
        {query.isError ? <p role="alert">The directory is temporarily unavailable. <button className="underline" onClick={() => void query.refetch()}>Try again</button></p>
          : query.isLoading ? <div id="directory-loading">Loading published services…</div>
          : !services.length ? <p>No services have been published yet.</p>
          : !results.length ? <p>No matches. <button className="underline" onClick={() => setFilters({})}>Clear filters</button></p>
          : results.map(item => <article key={item.id} className="space-y-3 rounded-xl border bg-white p-6">
            <div className="flex flex-wrap justify-between gap-3"><h2 className="break-all text-xl font-semibold">
              <a className="text-blue-700 underline-offset-4 hover:underline" href={"/services/" + item.id}>{item.name}</a></h2>
              <strong>{item.price} test USDC / call</strong></div>
            <p className="break-words">{item.description}</p>
            <p className="text-sm text-slate-600">{item.category} · HTTP and MCP · Base Sepolia · {item.checked
              ? "Metadata " + item.outcome + " on " + item.checked.slice(0, 10) : "Metadata check pending"}</p>
            <a className="inline-block font-semibold text-blue-700 underline" href={"/services/" + item.id}>View inputs and connections</a>
          </article>)}
      </section>
      <a className="inline-block font-semibold text-blue-700 underline" href="/docs/seller/testnet-demo">Try the testnet walkthrough</a>
    </main><Footer /></div>;
}
