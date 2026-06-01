#!/usr/bin/env node
/**
 * Buyer browse load test — Plan P4.C091.
 *
 * Hits the hot read paths (homepage, category, product, search) at
 * configurable concurrency. autocannon-style report: requests/sec,
 * latency p50/p95/p99, error rate.
 *
 * Run:
 *   npx autocannon -c 100 -d 30 http://localhost:3000/
 *   node scripts/loadtest/buyer-browse.mjs           # full sweep
 *   node scripts/loadtest/buyer-browse.mjs --quick   # 10 reqs/path, smoke
 *
 * Why a custom runner rather than just curl autocannon at every
 * path: real buyer sessions hit several paths in sequence and we
 * want to know the *combined* impact (DB connection-pool starvation,
 * query-plan reuse, FX-cache warm vs cold). This script fans out
 * concurrency across paths.
 *
 * Targets per Build Spec §17.1:
 *   • read p95 ≤ 200ms
 *   • write p95 ≤ 800ms
 *   • LCP ≤ 2.5s mobile 4G (separate Lighthouse run)
 */

import { performance } from "node:perf_hooks";

const BASE = process.env.LOAD_BASE_URL ?? "http://localhost:3000";
const QUICK = process.argv.includes("--quick");
const CONCURRENCY = QUICK ? 5 : Number(process.env.LOAD_CONCURRENCY ?? 100);
const DURATION_SECONDS = QUICK ? 5 : Number(process.env.LOAD_DURATION ?? 30);

// Hot read paths. Each path's `weight` is its share of the
// concurrent VU pool — proportions roughly match the Build Spec
// §17.1 traffic mix (40% homepage, 25% category, 25% product, 10%
// search).
const PATHS = [
  { name: "homepage", url: "/", weight: 0.4 },
  { name: "category", url: "/c/handwoven-textiles", weight: 0.25 },
  { name: "product", url: "/products/banarasi-shawl-priya-1", weight: 0.25 },
  { name: "search", url: "/search?q=kashmir", weight: 0.1 },
];

async function runPath(name, url, deadline) {
  const samples = [];
  let errors = 0;
  while (performance.now() < deadline) {
    const t0 = performance.now();
    try {
      const res = await fetch(`${BASE}${url}`, { redirect: "manual" });
      if (res.status >= 500) errors += 1;
      // Drain body so the connection releases — autocannon does this
      // under the hood; we mimic it.
      await res.arrayBuffer();
    } catch {
      errors += 1;
    }
    samples.push(performance.now() - t0);
  }
  return { name, samples, errors };
}

function summarise(name, samples, errors, durationMs) {
  if (samples.length === 0) {
    return {
      name,
      rps: 0,
      p50: 0,
      p95: 0,
      p99: 0,
      errors,
      total: 0,
    };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const p = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  return {
    name,
    rps: (samples.length / (durationMs / 1000)).toFixed(1),
    p50: p(0.5).toFixed(1),
    p95: p(0.95).toFixed(1),
    p99: p(0.99).toFixed(1),
    errors,
    total: samples.length,
  };
}

async function main() {
  console.log(
    `Load test: ${BASE} · ${CONCURRENCY} concurrent VUs · ${DURATION_SECONDS}s · QUICK=${QUICK}`,
  );

  const deadline = performance.now() + DURATION_SECONDS * 1000;
  const workers = [];
  for (let i = 0; i < CONCURRENCY; i++) {
    // Pick a path weighted by share so the connection pool sees a
    // realistic mix throughout the run.
    let r = Math.random();
    let chosen = PATHS[0];
    for (const path of PATHS) {
      if (r < path.weight) {
        chosen = path;
        break;
      }
      r -= path.weight;
    }
    workers.push(runPath(chosen.name, chosen.url, deadline));
  }
  const results = await Promise.all(workers);

  // Aggregate by path name.
  const byPath = new Map();
  for (const r of results) {
    const existing = byPath.get(r.name);
    if (existing) {
      existing.samples.push(...r.samples);
      existing.errors += r.errors;
    } else {
      byPath.set(r.name, { samples: r.samples.slice(), errors: r.errors });
    }
  }

  const durationMs = DURATION_SECONDS * 1000;
  console.log("\nPer-path:");
  for (const [name, agg] of byPath) {
    console.log(JSON.stringify(summarise(name, agg.samples, agg.errors, durationMs)));
  }

  // Global rollup.
  const all = [...byPath.values()].reduce((acc, a) => acc.concat(a.samples), []);
  const totalErrors = [...byPath.values()].reduce((acc, a) => acc + a.errors, 0);
  console.log("\nOverall:");
  console.log(JSON.stringify(summarise("all", all, totalErrors, durationMs)));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
