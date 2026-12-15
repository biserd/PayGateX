// Routine web releases only. Keep the production container, D1 and secrets in place.
import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { publicDemo } from "../shared/public-demo.ts";

const mode = process.argv[2];
assert(["check", "deploy"].includes(mode), "Usage: node scripts/release-web.mjs check|deploy");
assert(Number(process.versions.node.split(".")[0]) >= 24, "Use Node 24 or newer");
// Existing custom domains belong to the infrastructure deployment. A web
// release can use a single-Worker editor token without access to the DNS zone.
const source = "deploy/cloudflare/wrangler.production.jsonc";
const config = "dist/private/web-deploy.json";
function webConfig() {
  const value = JSON.parse(readFileSync(source,"utf8"));
  const absolute = path => resolve(dirname(source),path);
  assert.equal(value.name,"paygate402");
  assert.equal(value.workers_dev,false);
  delete value.routes;
  value.main=absolute(value.main);
  value.assets.directory=absolute(value.assets.directory);
  for (const db of value.d1_databases) db.migrations_dir=absolute(db.migrations_dir);
  for (const c of value.containers) {
    c.image=absolute(c.image);
    c.image_build_context=absolute(c.image_build_context);
  }
  mkdirSync(dirname(config),{recursive:true});
  writeFileSync(config,JSON.stringify(value));
}
const stamp = "dist/private/web-release.json";
const origin = "https://paygate402.com";
const git = (...args) => execFileSync("git", args, {encoding:"utf8"}).trim();
const head = git("rev-parse", "HEAD");
const run = command => execSync(command, {stdio:"inherit"});
function wrangler(args, json = false) {
  const cli = process.env.PAYGATE_WRANGLER_CLI;
  const options = {encoding:"utf8", stdio:json ? ["ignore","pipe","inherit"] : "inherit"};
  const params = [...args, "--config", config, ...(json ? ["--json"] : [])];
  // The fallback only receives fixed arguments and a hex Git revision.
  const out = cli ? execFileSync(process.execPath, [cli, ...params], options)
    : execSync("npx --yes wrangler@4.162.0 " + params.join(" "), options);
  if (json) return JSON.parse(out);
}
function clean() {
  assert.equal(git("branch", "--show-current"), "main");
  assert.equal(git("rev-parse", "HEAD"), head);
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "", "Commit only the intended changes first");
  assert.equal(git("ls-files", "--others", "--exclude-standard", "--", "client", "shared", "deploy", "server", "scripts"), "",
    "Untracked build inputs present");
}
function fingerprint() {
  const hash = createHash("sha256");
  const files = readdirSync("dist/public", {recursive:true, withFileTypes:true});
  assert(!files.some(file => file.isSymbolicLink()), "Unexpected link in release");
  for (const path of files.filter(f => f.isFile()).map(f => join(f.parentPath,f.name)).sort()) {
    hash.update(path).update("\0").update(createHash("sha256").update(readFileSync(path)).digest());
  }
  return hash.digest("hex");
}
const deploy = ["deploy", "--keep-vars", "--containers-rollout=none"];
function current() {
  const {versions, annotations} = wrangler(["deployments", "status"], true);
  assert.equal(versions.length, 1, "Cannot replace a split rollout");
  assert.equal(versions[0].percentage, 100);
  const revision = /^([0-9a-f]{7,40})\b/.exec(annotations?.["workers/message"] ?? "")?.[1];
  assert(revision, "Unknown production baseline");
  return {id:versions[0].version_id, commit:git("rev-parse", "--verify", revision+"^{commit}")};
}
function remote() {
  assert.match(git("remote","get-url","origin"), /^(?:https:\/\/github\.com\/|git@github\.com:)biserd\/PayGateX(?:\.git)?$/i);
  assert.equal(git("ls-remote","origin","refs/heads/main").split(/\s/)[0], head, "Release must match GitHub main");
}
async function verify() {
  const html = readFileSync("dist/public/index.html","utf8");
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(m => m[1]);
  assert(assets.some(path => path.endsWith(".js")) && assets.some(path => path.endsWith(".css")));
  const get = async path => {
    const res = await fetch(origin+path,{redirect:"error",signal:AbortSignal.timeout(15000)});
    assert.equal(res.status,200,path+" returned "+res.status);
    return res;
  };
  for (let attempt=1; ; attempt++) {
    try {
      const health = await (await get("/healthz")).json();
      assert(health.ok && health.database === "d1");
      const dashboard = await get("/dashboard");
      assert(dashboard.headers.get("x-robots-tag")?.includes("noindex"));
      const body = await dashboard.text();
      for (const path of assets) {
        assert(body.includes(path), "Waiting for Dashboard assets");
        const live = Buffer.from(await (await get(path)).arrayBuffer());
        assert(live.equals(readFileSync("dist/public"+path)), "Asset mismatch for "+path);
      }
      assert((await (await get("/sitemap.xml")).text()).includes(origin+"/services/"+publicDemo.id+"</loc>"));
      break;
    } catch (error) {
      if (attempt >= 6) throw error;
      await wait(5000);
    }
  }
  console.log("Verified production D1 health, private Dashboard, exact assets and forecast sitemap entry");
  run("npm run check:seo");
  run("node scripts/growth-cycle.mjs verify");
}

clean();
webConfig();
if (mode === "check") {
  for (const task of ["check:paygate","test:readiness","test:paygate:d1","build:web","check:seo:local"]) {
    run("npm run "+task);
  }
  run("node scripts/browser-public.cjs");
  run("node scripts/browser-seller.cjs");
  wrangler([...deploy, "--dry-run"]);
  clean();
  mkdirSync("dist/private", {recursive:true});
  writeFileSync(stamp, JSON.stringify({head, assets:fingerprint(), checked:Date.now()}));
  console.log("Web release checks passed", head);
} else {
  remote();
  const previous = current();
  console.log("Previous Worker", previous.id, previous.commit);
  git("merge-base","--is-ancestor",previous.commit,head);
  const changes = git("diff","--name-only","--no-renames",previous.commit,head).split("\n").filter(Boolean);
  const supported = /^(?:client\/|docs\/|scripts\/(?:browser-[\w-]+\.cjs|release-web\.mjs|growth-(cycle|signals)\.mjs|check-[\w-]+seo\.mjs|prerender-public\.mjs)$|shared\/(?:public-pages|service-page)\.ts$|deploy\/cloudflare\/catalog\.js$|deploy\/growth\/|\.github\/workflows\/paygate-(?:web|production-(?:image|seo))\.yml$)/;
  for (const path of changes) assert(supported.test(path), "Outside web release scope: "+path);
  const release = JSON.parse(readFileSync(stamp,"utf8"));
  assert.equal(release.head, head, "Run checks on this commit first");
  assert(Date.now() >= release.checked && Date.now()-release.checked < 3600000, "Repeat stale release checks");
  assert.equal(fingerprint(), release.assets, "Build changed since checks");
  clean();
  if (head === previous.commit) {
    await verify();
  } else {
    wrangler([...deploy, "--message", head]);
    const active = current();
    assert.equal(active.commit, head, "Check Cloudflare rollout");
    try {
      await verify();
    } catch (error) {
      console.warn("Production verification failed. Retrying before rollback.");
      await wait(10000);
      try {
        await verify();
      } catch {
        if (current().id === active.id) {
          wrangler(["rollback", previous.id, "--yes", "--message", previous.commit]);
          assert.equal(current().id, previous.id);
          console.error("Restored previous Worker", previous.id);
        }
        throw error;
      }
    }
  }
}
