import { useEffect } from "react";
import { PublicHeader } from "@/components/public-header";
import { PreviewPaidCall } from "@/components/preview-paid-call";
import { ArrowRight, Braces, FlaskConical, ReceiptText, SlidersHorizontal } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useSEO } from "@/hooks/use-seo";

const steps = [
  { title: "Connect your API", detail: "Enter an endpoint URL or import an OpenAPI operation. Choose which inputs to pass to your API." },
  { title: "Set your price", detail: "Choose what to charge per call and which wallet receives payments. Send a test request before you publish." },
  { title: "Share your link", detail: "Share your HTTP or MCP link with customers. See calls and payments in your Dashboard, where you can change the price or pause access." },
];

export default function Landing() {
  const { user } = useAuth();
  const connectHref = user ? "/dashboard" : "/auth";
  useSEO({
    title: "x402 API Proxy for Pay-Per-Call APIs",
    description: "Add x402 payments to an API you already run. Try a sample call, test with USDC on Base Sepolia, and publish a paid HTTP endpoint and MCP tool.",
    path: "/",
  });
  useEffect(() => {
    // Direct links can arrive before the SPA has rendered their target.
    const section = window.location.hash.slice(1);
    if (["how-it-works", "for-buyers", "try-demo"].includes(section)) {
      document.getElementById(section)?.scrollIntoView();
    }
  }, []);

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-950 [font-family:Geist,system-ui,sans-serif] selection:bg-blue-200">
      <PublicHeader />
      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 sm:px-10 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-28">
          <div>
            <h1 className="max-w-[15ch] text-4xl font-semibold leading-[1.03] tracking-[-0.06em] sm:text-6xl xl:text-[70px]">Make your API payable by AI agents.</h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-600 sm:text-xl">Connect your API, set a price, and publish HTTP and MCP connections. PayGate402 verifies each x402 payment before it calls your API.</p>
            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
              <a href={connectHref} className="inline-flex items-center gap-2.5 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800">
                {user ? "Open Dashboard" : "Connect your API"} <ArrowRight size={17} aria-hidden="true" />
              </a>
              <a href="/docs/seller/testnet-demo" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-blue-700">Try the testnet demo <ArrowRight size={15} aria-hidden="true" /></a>
            </div>
            <p className="mt-5 flex items-center gap-2 text-sm text-slate-600"><FlaskConical size={16} className="shrink-0 text-blue-700" aria-hidden="true" /> Payments currently use test USDC on Base Sepolia.</p>
          </div>
          <PreviewPaidCall connectHref={connectHref} />
        </section>
        <section id="how-it-works" className="scroll-mt-24 border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-5 py-14 sm:px-10 sm:py-20">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">How it works</h2>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {steps.map(({ title, detail }, index) => {
                const Icon = [Braces, SlidersHorizontal, ReceiptText][index];
                return <article key={title} className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
                  <Icon size={22} className="text-blue-700" aria-hidden="true" />
                  <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                  <p className="mt-2 leading-relaxed text-slate-600">{detail}</p>
                </article>;
              })}
            </div>
            <p className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <a href="/tools/x402-pricing-calculator" className="font-semibold text-blue-700 underline underline-offset-4">Calculate your price per API call</a>
              <a href="/docs/seller/dashboard" className="font-semibold text-blue-700 underline underline-offset-4">Publish your first API from the Dashboard</a>
              <a href="/docs/seller/api" className="font-semibold text-blue-700 underline underline-offset-4">Automate setup from CI</a>
            </p>
          </div>
        </section>
        <section id="for-buyers" aria-labelledby="payment-section-title" className="mx-auto grid max-w-7xl scroll-mt-24 items-start gap-8 px-5 py-14 sm:px-10 sm:py-20 md:grid-cols-2 lg:gap-14">
          <div>
            <h2 id="payment-section-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">How customers pay</h2>
            <p className="mt-4 max-w-lg leading-relaxed text-slate-600">Customers use your link to see the price and required inputs. An app, script, or AI agent with payment support can then pay in USDC for each call.</p>
            <p className="mt-6 flex max-w-lg gap-3 text-sm leading-relaxed text-slate-600">
              <ReceiptText size={18} className="mt-0.5 shrink-0 text-blue-700" aria-hidden="true" />
              If a call is interrupted, customers can use their purchase link to get the result and receipt without paying again.
            </p>
            <a href="/docs/seller/buyer-payments" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-900">
              Read the payment guide <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
          <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="text-lg font-semibold">What customers receive</h3>
            <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-slate-600">
              <li>The input schema, price, and Base Sepolia network before payment.</li>
              <li>The API response and a receipt after payment settles.</li>
              <li>A private purchase link to retrieve the result after a disconnect.</li>
            </ol>
          </article>
        </section>
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-8 text-sm sm:px-10">
          <a href="/" className="font-semibold">PayGate402</a>
          <nav aria-label="Footer" className="flex flex-wrap gap-5 text-slate-600">
            <a href="/directory" className="hover:text-blue-700">Directory</a>
            <a href="/faq" className="hover:text-blue-700">FAQ</a>
            <a href="/contact" className="hover:text-blue-700">Contact</a>
            <a href="/privacy" className="hover:text-blue-700">Privacy</a>
            <a href="/terms" className="hover:text-blue-700">Terms</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
