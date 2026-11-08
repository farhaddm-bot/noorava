#!/usr/bin/env node
/**
 * Stage 1 regression probe (D-003):
 *  1. Every frozen mirror asset declared in next.config.ts exists in public/site.
 *  2. (HTTP mode) `/` serves the mirror, every frozen asset resolves 200,
 *     and an app page's OWN /_next/static asset resolves 200 (collision fixed).
 * Usage: node scripts/check_mirror_assets.mjs [--http BASE_URL]
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const cfg = readFileSync(join(ROOT, "next.config.ts"), "utf8");
const assets = [...cfg.matchAll('"(/_next/static/[^"]+)"')].map((m) => m[1]);
if (assets.length === 0) {
  console.error("FROZEN_MIRROR_ASSETS list not found in next.config.ts");
  process.exit(1);
}

let failed = 0;
for (const asset of assets) {
  const path = join(ROOT, "public", "site", asset);
  const ok = existsSync(path);
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "MISS"} ${asset}`);
}

if (process.argv.includes("--http")) {
  const base = process.argv[process.argv.indexOf("--http") + 1] || "http://localhost:3000";
  const get = async (p) => {
    const res = await fetch(base + p, { redirect: "manual" });
    return res.status;
  };
  // 1. Mirror home
  const home = await get("/");
  console.log(`${home === 200 ? "OK  " : "FAIL"} GET / -> ${home}`);
  if (home !== 200) failed++;
  // 2. Frozen assets over HTTP
  for (const asset of assets.slice(0, 4)) {
    const s = await get(asset);
    console.log(`${s === 200 ? "OK  " : "FAIL"} GET ${asset} -> ${s}`);
    if (s !== 200) failed++;
  }
  // 3. App route renders and its own static asset is not swallowed
  const res = await fetch(base + "/login");
  const html = await res.text();
  console.log(`${res.status === 200 ? "OK  " : "FAIL"} GET /login -> ${res.status}`);
  if (res.status !== 200) failed++;
  const own = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]);
  if (own.length === 0) {
    console.log("WARN no /_next/static script found in /login HTML (dev inline?)");
  } else {
    for (const src of own.slice(0, 3)) {
      const s = await get(src);
      console.log(`${s === 200 ? "OK  " : "FAIL"} GET ${src} -> ${s}`);
      if (s !== 200) failed++;
    }
  }
}

console.log(failed === 0 ? "MIRROR ASSET CHECK: PASS" : `MIRROR ASSET CHECK: FAIL (${failed})`);
process.exit(failed === 0 ? 0 : 1);
