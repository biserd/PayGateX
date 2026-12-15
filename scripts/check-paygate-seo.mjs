import { auditSite } from "./check-site-seo.mjs";

const { issues, pages, links } = await auditSite();
if (issues.length) {
  for (const issue of issues) console.error(issue.message);
  process.exitCode = 1;
} else {
  console.log("PayGate402 SEO checks passed for " + pages + " sitemap pages and " + links + " internal URLs.");
}
