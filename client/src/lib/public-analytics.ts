import { indexablePages, siteOrigin } from "@shared/public-pages";
import { landingEntry } from "@shared/acquisition";

const measurement = "G-37XNGFDSN4";
type Action = "pricing_edited" | "sample_started" | "sample_completed" | "sample_failed"
  | "setup_started" | "estimate_shared" | "terms_inspected" | "simulation_completed" | "manifest_exported";

let send: ((event: Action, done?: () => void) => void) | undefined;
export function measure(event: Action) { send?.(event); }

// A hard navigation can discard queued events. Let the Google tag flush the
// handoff, but keep sign-in available even if tracking is blocked.
export function trackSetup() {
  if (!send) return;
  const emit = send;
  return new Promise<void>(resolve => {
    const timer = setTimeout(resolve, 500);
    try {
      emit("setup_started", () => { clearTimeout(timer); resolve(); });
    } catch { clearTimeout(timer); resolve(); }
  });
}

// Only public documents. Never install the Google tag on a sign-in or seller page.
// Record action names, never form values, free text, prices or full referral URLs.
export function startPublicAnalytics() {
  const url = new URL(location.href);
  if (send || url.origin !== siteOrigin || !indexablePages.has(url.pathname)
      || ["/contact", "/privacy", "/terms"].includes(url.pathname)) return;
  if (url.hash && !document.getElementById(url.hash.slice(1))) return;
  const params = url.searchParams;
  const [,source,campaign] = landingEntry(url, null)!.split("|");
  for (const [key, value] of params) {
    if (params.getAll(key).length !== 1) return;
    if (key === "utm_source" && source !== "untagged") continue;
    if (key === "utm_campaign" && campaign !== "none") continue;
    if (key === "utm_medium" && /^(organic|social|referral|email|cpc|community|link)$/.test(value)) continue;
    return;
  }

  let referrer = "";
  try {
    const from = new URL(document.referrer);
    if (/^https?:$/.test(from.protocol) && from.origin !== url.origin) referrer = from.origin + "/";
  } catch { /* Direct entry. */ }
  const page = { page_location: url.origin + url.pathname, page_referrer: referrer };
  const data = window as Window & { dataLayer?: IArguments[] };
  function tag(..._args: unknown[]) { (data.dataLayer ??= []).push(arguments); }
  tag("js", new Date());
  tag("config", measurement, {
    ...page, allow_google_signals: false, allow_ad_personalization_signals: false,
    ...(source !== "untagged" ? { campaign_source: source,
      campaign_medium: params.get("utm_medium") || (["google","bing"].includes(source) ? "organic" : "referral") } : {}),
    ...(campaign !== "none" ? { campaign_name: campaign } : {}),
  });
  const seen = new Set<Action>();
  send = (event, done) => {
    if (seen.has(event)) { done?.(); return; }
    seen.add(event);
    tag("event", event, done ? { ...page, event_callback: done, event_timeout: 450 } : page);
  };
  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "no-referrer";
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurement;
  document.head.appendChild(script);
}
