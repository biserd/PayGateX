const sources = [
  "https://docs.x402.org/extensions/bazaar",
  "https://docs.cdp.coinbase.com/x402/seller/facilitator",
  "https://developers.cloudflare.com/monetization-gateway/x402/",
  "https://docs.payai.network/",
  "https://x402.new/",
  "https://www.x402scan.com/",
  "https://pay.sh/",
  "https://xpay.sh/",
  "https://github.com/x402-foundation/x402/releases",
];

export async function checkSources(cached,limit=3,retry=false) {
  if (!Number.isInteger(limit) || limit < 0 || limit > sources.length) throw Error("Invalid page budget");
  const changes=[];
  const pending = sources.filter(url => retry ? cached[url]?.unavailable : Date.now() - (cached[url]?.checked ?? 0) > 7 * 86400000)
    .sort((a,b) => (cached[a]?.checked ?? 0) - (cached[b]?.checked ?? 0));
  for (const url of pending.slice(0,limit)) {
    const previous = cached[url] ?? {};
    const checked = Date.now();
    try {
      const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000),
        headers: previous.etag ? { "If-None-Match": previous.etag } : {} });
      if (response.status === 304) {
        cached[url] = { ...previous, checked, unavailable: false };
        continue;
      }
      if (!response.ok) throw Error(String(response.status));
      let html = "";
      const decoder = new TextDecoder();
      for await (const chunk of response.body) {
        html += decoder.decode(chunk,{stream:true});
        if (html.length > 1500000) throw Error("page exceeds budget");
      }
      const normalized = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ");
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(normalized))),n=>n.toString(16).padStart(2,"0")).join("");
      cached[url] = { checked, hash, etag: response.headers.get("etag") };
      if (hash !== previous.hash) changes.push({url,status:previous.hash?"changed":"baseline"});
    } catch {
      cached[url] = { ...previous, checked, unavailable: true };
      changes.push({url,status:"unavailable"});
    }
  }
  return changes;
}
