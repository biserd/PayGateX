import { publicDemo } from "../shared/public-demo.ts";
import { appPages, indexablePages, isServicePath, siteOrigin } from "../shared/public-pages.ts";

export async function auditSite(maxRequests = Infinity) {
  const demoPath = "/services/" + publicDemo.id;
  const issues = [];
  const firstParty = new Set([siteOrigin, siteOrigin.replace("://", "://www.")]);
  const pages = new Map();
  const links = new Map();

  function check(ok, url, message) {
    if (!ok) issues.push(new Error(url + " — " + message));
  }

  let requests = 0;
  function fetchPage(url) {
    if (++requests > maxRequests) throw Error("SEO request limit reached");
    return fetch(url, {
      redirect: "manual",
      headers: { Accept: "text/html,application/xhtml+xml,application/xml,text/plain,*/*" },
      signal: AbortSignal.timeout(15000),
    });
  }

  async function inspect(url, verify) {
    try {
      const response = await fetchPage(url);
      try {
        await verify(response);
      } finally {
        if (!response.bodyUsed) await response.body?.cancel();
      }
    } catch (error) {
      check(false, url, error.message);
    }
  }

  function decode(value) {
    return value.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi, entity => {
      const named = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
      if (named[entity]) return named[entity];
      const hex = entity.startsWith("&#x");
      const code = Number.parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    });
  }

  function attributes(tag) {
    return Object.fromEntries([...tag.matchAll(/([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/gi)]
      .map(([, name, double, single, plain]) => [name.toLowerCase(), decode(double ?? single ?? plain)]));
  }

  function headerNoIndex(response) {
    return /\b(?:noindex|none)\b/i.test(response.headers.get("x-robots-tag") ?? "");
  }

  function readRobots(body) {
    const groups = [];
    let group = { agents: [], rules: [] };
    for (const line of body.split(/\r?\n/)) {
      const [, field, value] = line.replace(/#.*/, "").match(/^\s*([\w-]+):\s*(.*?)\s*$/) ?? [];
      switch (field?.toLowerCase()) {
        case "user-agent":
          if (group.rules.length) {
            groups.push(group);
            group = { agents: [], rules: [] };
          }
          group.agents.push(value.toLowerCase());
          break;
        case "allow":
        case "disallow":
          if (group.agents.length) group.rules.push({ field: field.toLowerCase(), path: value });
          break;
      }
    }
    groups.push(group);
    const specific = groups.filter(({ agents }) => agents.includes("googlebot"));
    const selected = specific.length ? specific : groups.filter(({ agents }) => agents.includes("*"));
    const rules = selected.flatMap(({ rules }) => rules.filter(({ path }) => path).map(rule => {
      const pattern = rule.path.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$(?!$)/g, "\\$");
      return { ...rule, pattern: new RegExp("^" + pattern) };
    }));
    return path => {
      const matching = rules.filter(rule => rule.pattern.test(path)).sort((a, b) =>
        b.path.length - a.path.length || Number(b.field === "allow") - Number(a.field === "allow"));
      return matching[0]?.field !== "disallow";
    };
  }

  async function checkSitemap() {
    const url = siteOrigin + "/sitemap.xml";
    await inspect(url, async response => {
      check(response.status === 200, url, "expected HTTP 200, received " + response.status);
      const body = await response.text();
      check(/<urlset\b[^>]*xmlns=["']http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']/i.test(body),
        url, "missing XML sitemap root and namespace");
      const actual = [...body.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map(([, value]) => decode(value));
      check(new Set(actual).size === actual.length, url, "contains duplicate URLs");
      const expected = new Set([...indexablePages].map(path => siteOrigin + path));
      for (const entry of expected) check(actual.includes(entry), url, "missing " + entry);
      if (actual.includes(siteOrigin + demoPath)) {
        expected.add(siteOrigin + demoPath);
        await checkIndexable(demoPath);
      } else {
        // A pause, failed metadata probe or stale check can legitimately remove the sample.
        console.warn("::warning::Forecast demo absent from sitemap. Check publication and metadata health at " + siteOrigin + demoPath);
      }
      for (const entry of actual) check(expected.has(entry), url, "unexpected URL " + entry);
    });
  }

  async function checkRobots() {
    const url = siteOrigin + "/robots.txt";
    await inspect(url, async response => {
      check(response.status === 200, url, "expected HTTP 200, received " + response.status);
      const body = await response.text();
      const sitemaps = [...body.matchAll(/^\s*Sitemap:\s*(\S+)/gim)].map(([, value]) => value);
      check(sitemaps.includes(siteOrigin + "/sitemap.xml"), url, "missing production sitemap declaration");
      const googlebotAllowed = readRobots(body);
      for (const path of indexablePages) check(googlebotAllowed(path), url, "Googlebot is blocked on " + path);
    });
  }

  async function checkIndexable(path) {
    const url = siteOrigin + path;
    await inspect(url, async response => {
      check(response.status === 200, url, "expected HTTP 200, received " + response.status);
      check(!headerNoIndex(response), url, "indexing prohibited by X-Robots-Tag");
      check(response.headers.get("content-type")?.includes("text/html"), url, "expected HTML");
      const html = (await response.text()).replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
      const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)?.[1] ?? "";
      const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => attributes(tag));
      const noIndexMeta = metas.some(meta =>
        /^(?:robots|googlebot)$/i.test(meta.name ?? "") && /\b(?:noindex|none)\b/i.test(meta.content ?? ""));
      check(!noIndexMeta, url, "indexing prohibited by an HTML robots meta tag");
      const canonicals = [...head.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => attributes(tag))
        .filter(link => link.rel?.toLowerCase().split(/\s+/).includes("canonical"));
      check(canonicals.length === 1 && canonicals[0].href === url, url, "expected one self-referencing canonical");
      const title = decode(head.match(/<title\b[^>]*>([^<]+)<\/title\s*>/i)?.[1]?.trim() ?? "");
      const description = metas.find(meta => meta.name?.toLowerCase() === "description")?.content?.trim();
      check(title && description, url, "missing title or meta description");
      check(/<div\b[^>]*\bdata-prerendered\b/i.test(html) || (path === "/directory" && html.includes("data-catalog")) || (path === demoPath && html.includes("Sample result")), url, "missing prerendered content");
      const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/gi)];
      check(headings.length === 1 && headings[0][1].replace(/<[^>]*>/g, "").trim(), url, "expected one rendered H1");
      pages.set(url, { title, description });

      for (const [tag] of html.matchAll(/<a\b[^>]*>/gi)) {
        const href = attributes(tag).href?.trim();
        if (!href || href.startsWith("#")) continue;
        try {
          const linked = new URL(href, url);
          if (!firstParty.has(linked.origin) || isServicePath(linked.pathname)) continue;
          linked.hash = "";
          linked.search = "";
          if (!links.has(linked.href)) links.set(linked.href, new Set());
          links.get(linked.href).add(path);
        } catch {
          check(false, url, "invalid link URL " + href);
        }
      }
    });
  }

  function checkUniqueMetadata() {
    for (const field of ["title", "description"]) {
      const seen = new Map();
      for (const [url, metadata] of pages) {
        const value = metadata[field];
        if (!value) continue;
        check(!seen.has(value), url, "duplicate " + field + " also used by " + seen.get(value));
        seen.set(value, url);
      }
    }
  }

  function checkReachability() {
    // A self-link or a cycle between isolated pages is not a route from the homepage.
    const reachable = new Set([siteOrigin + "/"]);
    for (const source of reachable) {
      const path = new URL(source).pathname;
      for (const [target, sources] of links) {
        if (pages.has(target) && sources.has(path)) reachable.add(target);
      }
    }
    for (const url of pages.keys()) check(reachable.has(url), url, "no HTML link path from homepage");
  }

  async function checkLink(url, sources) {
    if (pages.has(url)) return;
    await inspect(url, async response => {
      if (response.ok) return;
      const location = response.headers.get("location");
      if (response.status === 308 && location && pages.has(new URL(location, url).href)) return;
      check(false, url, "linked from " + [...sources].join(", ") + " and returned HTTP " + response.status);
    });
  }

  const privateUrls = ["/auth", "/dashboard"].filter(path => appPages.has(path)).map(path => [path, 200]);
  await Promise.all([checkRobots(), checkSitemap(), ...[...indexablePages].map(checkIndexable),
    ...[...privateUrls, ["/docs/paygate-seo-check-missing", 404]].map(([path, status]) =>
      inspect(siteOrigin + path, response => {
        check(response.status === status, path, "expected HTTP " + status + ", received " + response.status);
        check(headerNoIndex(response), path, "expected X-Robots-Tag noindex");
      })),
    inspect(siteOrigin.replace("://", "://www.") + "/docs", response => {
      check(response.status === 308 && response.headers.get("location") === siteOrigin + "/docs",
        "www redirect", "expected a permanent redirect to the canonical host");
    }),
  ]);

  checkUniqueMetadata();
  checkReachability();
  const entries = [...links.entries()];
  for (let start = 0; start < entries.length; start += 8) {
    await Promise.all(entries.slice(start, start + 8).map(([url, sources]) => checkLink(url, sources)));
  }
  return { issues, pages: pages.size, links: links.size };
}
