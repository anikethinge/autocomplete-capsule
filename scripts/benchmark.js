import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { AutocompleteEngine, linearPrefixScan } from "../packages/engine/index.js";

const base = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/dictionary.json"), "utf-8"));
const QUERIES = ["al", "alg", "au", "com", "da", "de", "in", "ja", "ma", "pr", "re", "se", "th", "wh"];

function scale(n) {
  const out = [...base];
  let i = 0;
  while (out.length < n) {
    const s = base[i % base.length];
    const k = Math.floor(i / base.length) + 1;
    out.push({ word: `${s.word}${k}`, freq: Math.max(10, Math.floor(s.freq / (k + 1))), category: s.category, tone: s.tone });
    i++;
  }
  return out.slice(0, n);
}

const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];
console.log("\n# PS-07 Benchmark: Prefix Trie vs. Linear Scan (English)\n");
console.log("| Words | Build | Trie p50 | Trie p95 | Linear p50 | Speedup | Compression |");
console.log("|---:|---:|---:|---:|---:|---:|---:|");

for (const size of [10000, 50000, 100000]) {
  const eng = new AutocompleteEngine();
  const info = eng.loadAll({ dictionary: scale(size) });
  const tArr = [], lArr = [];
  for (let r = 0; r < 15; r++) {
    for (const q of QUERIES) {
      let t = performance.now();
      eng.suggest(q, { runBenchmark: false, enableFuzzy: false });
      tArr.push(performance.now() - t);
      t = performance.now();
      linearPrefixScan(eng.entriesArray, q, 8);
      lArr.push(performance.now() - t);
    }
  }
  tArr.sort((a, b) => a - b); lArr.sort((a, b) => a - b);
  const tp50 = pct(tArr, 0.5), tp95 = pct(tArr, 0.95), lp50 = pct(lArr, 0.5);
  console.log(`| ${size.toLocaleString()} | ${info.loadMs} ms | ${tp50.toFixed(3)} ms | ${tp95.toFixed(3)} ms | ${lp50.toFixed(3)} ms | **${(lp50 / Math.max(0.001, tp50)).toFixed(1)}×** | ${info.trieStats.compressionPct}% |`);
}
console.log("");
