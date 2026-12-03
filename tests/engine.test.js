import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AutocompleteEngine } from "../packages/engine/index.js";

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const engine = new AutocompleteEngine();
const stats = engine.loadAll({
  dictionary: JSON.parse(fs.readFileSync(path.join(DATA, "dictionary.json"), "utf-8")),
  bigrams: JSON.parse(fs.readFileSync(path.join(DATA, "bigrams.json"), "utf-8")),
});

let passed = 0;
function test(name, fn) {
  try { fn(); console.log(`  PASS: ${name}`); passed++; }
  catch (e) { console.error(`  FAIL: ${name}: ${e.message}`); process.exitCode = 1; }
}

console.log(`\nRunning English PS-07 Test Suite (${stats.wordCount.toLocaleString()} words):\n`);
test("1. Exact prefix ranked lookup ('alg' -> 'algorithm')", () => assert.equal(engine.suggest("alg").suggestions[0].word, "algorithm"));
test("2. Case-insensitivity & empty safety", () => { assert.equal(engine.suggest("  ALG").suggestions[0].word, "algorithm"); assert.equal(engine.suggest("   ").suggestions.length, 0); });
test("3. Bounded Levenshtein typo recovery ('algoritm' -> 'algorithm')", () => assert.ok(engine.suggest("algoritm").suggestions.some((s) => s.word === "algorithm")));
test("4. Personal profile trigger ('Hello, my name is ')", () => { engine.setProfile({ name: "Aniket Hinge" }); assert.equal(engine.suggest("Hello, my name is ").suggestions[0].word, "Aniket Hinge"); });
test("5. English bigram next-word prediction ('good ' -> 'morning')", () => assert.equal(engine.suggest("good ").suggestions[0].word, "morning"));
test("6. Formal tone ranking boost ('reg' -> 'regards'/'regarding')", () => assert.ok(["regards", "regarding"].includes(engine.suggest("reg", { tone: "formal" }).suggestions[0].word)));
test("7. Click-learning promotes lower-ranked word to #1", () => {
  const target = engine.suggest("auto").suggestions[3].word;
  for (let i = 0; i < 4; i++) engine.learn({ selectedWord: target, typedPrefix: "auto" });
  assert.equal(engine.suggest("auto").suggestions[0].word, target);
});
test("8. Custom insert & bottom-up Trie deletion pruning", () => {
  engine.addWord({ word: "zyxwvutcustom", freq: 9500, category: "tech" });
  assert.equal(engine.suggest("zyxwv").suggestions[0].word, "zyxwvutcustom");
  const del = engine.deleteWord("zyxwvutcustom");
  assert.equal(del.deleted, true);
  assert.ok(del.prunedNodes >= 8);
});
console.log(`\nSummary: ${passed}/8 tests passed.\n`);
