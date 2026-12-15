import { checkSources } from "../deploy/growth/signals.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const directory = join("dist", "private-research");
const file = join(directory,"signals.json");
const cached = await readFile(file,"utf8").then(JSON.parse).catch(e => {
  if (e.code === "ENOENT") return {};
  throw e;
});
const limit = Number(process.env.PAYGATE_RESEARCH_PAGES ?? 3);
for (const change of await checkSources(cached,limit,process.argv.includes("--retry-unavailable"))) console.log(change.status,change.url);
if (limit) {
  await mkdir(directory, {recursive:true});
  await writeFile(file, JSON.stringify(cached,null,2));
}
console.log("Firecrawl requests 0. DataForSEO requests 0. No publication.");
