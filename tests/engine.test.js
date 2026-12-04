import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AutocompleteEngine, isPureEnglishWord } from "../packages/engine/index.js";
import { evaluateSite } from "../apps/extension/sites.js";

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const dictionary = JSON.parse(fs.readFileSync(path.join(DATA, "dictionary.json"), "utf-8"));
const moreDictionary = JSON.parse(fs.readFileSync(path.join(DATA, "more-dictionary.json"), "utf-8"));
const bigrams = JSON.parse(fs.readFileSync(path.join(DATA, "bigrams.json"), "utf-8"));
const trigrams = JSON.parse(fs.readFileSync(path.join(DATA, "trigrams.json"), "utf-8"));

const engine = new AutocompleteEngine();
const stats = engine.loadAll({ dictionary, moreDictionary, bigrams, trigrams });

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (e) {
    console.error(`  FAIL: ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

console.log(`\nRunning Pure-English Smart v3 Suite (${stats.totalWordCount.toLocaleString()} words, ${stats.trigramCount} trigrams):\n`);

test("1. Exact prefix ranked lookup ('alg' -> 'algorithm', 'pro' includes 'project', 'pr' includes 'program')", () => {
  assert.equal(engine.suggest("alg").suggestions[0].word, "algorithm");
  const pr = engine.suggest("pr", { limit: 4 }).suggestions.map((s) => s.word);
  assert.ok(pr.includes("program"), `Expected 'program' in top 4 for 'pr', got ${pr}`);
  const pro = engine.suggest("pro", { limit: 4 }).suggestions.map((s) => s.word);
  assert.ok(pro.includes("project"), `Expected 'project' in top 4 for 'pro', got ${pro}`);
});

test("2. Case-insensitivity, sentence-start capitalization & empty safety", () => {
  assert.equal(engine.suggest("  ALG").suggestions[0].word, "algorithm");
  assert.equal(engine.suggest("   ").suggestions.length, 0);
  const cap = engine.suggest("Th", { limit: 4 }).suggestions.map((s) => s.display);
  assert.ok(cap.every((d) => /^[A-Z]/.test(d)), `Expected capitalized displays for 'Th', got ${cap}`);
});

test("3. Bounded Levenshtein typo recovery ('algoritm' -> 'algorithm')", () => {
  assert.ok(engine.suggest("algoritm").suggestions.some((s) => s.word === "algorithm"));
});

test("4. Profile trigger precision ('my name is ' triggers name, 'i am ' predicts prose)", () => {
  engine.setProfile({ name: "Aniket Hinge" });
  assert.equal(engine.suggest("Hello, my name is ").suggestions[0].word, "Aniket Hinge");
  const iam = engine.suggest("I am ", { limit: 4 }).suggestions.map((s) => s.word);
  assert.ok(iam.includes("working") || iam.includes("writing"), `Expected prose for 'I am ', got ${iam}`);
  assert.ok(!iam.includes("Aniket Hinge"), "Should not hijack 'I am ' with full name");
});

test("5. English bigrams & 3-word trigrams ('good ', 'let me ', 'looking forward ')", () => {
  assert.equal(engine.suggest("good ").suggestions[0].word, "morning");
  const letMe = engine.suggest("let me ", { limit: 4 }).suggestions.map((s) => s.word);
  assert.ok(letMe.includes("know"), `Expected 'know' for 'let me ', got ${letMe}`);
  const lf = engine.suggest("looking forward ", { limit: 4 }).suggestions.map((s) => s.word);
  assert.ok(lf[0].startsWith("to"), `Expected 'to...' for 'looking forward ', got ${lf}`);
});

test("6. Tone ranking boosts (formal, tech, academic)", () => {
  assert.ok(["regards", "regarding"].includes(engine.suggest("reg", { tone: "formal" }).suggestions[0].word));
  const acad = engine.suggest("hypo", { tone: "academic" }).suggestions.map((s) => s.word);
  assert.ok(acad.includes("hypothesis"));
});

test("7. Contractions & no exact self-echo ('cant' -> \"can't\", 'im' -> \"I'm\")", () => {
  const cant = engine.suggest("cant", { limit: 4 }).suggestions.map((s) => s.display);
  assert.equal(cant[0], "can't");
  assert.ok(!cant.includes("cant"));
  assert.equal(engine.suggest("im", { limit: 4 }).suggestions[0].display, "I'm");
});

test("8. Click-learning & passive observation adapt ranking", () => {
  const target = engine.suggest("auto").suggestions[3].word;
  for (let i = 0; i < 4; i++) engine.learn({ selectedWord: target, typedPrefix: "auto" });
  assert.equal(engine.suggest("auto").suggestions[0].word, target);

  engine.observeSentence("quantum computing ");
  assert.ok(engine.suggest("quantum ").suggestions.some((s) => s.word === "computing"));
});

test("9. Custom insert & bottom-up Trie deletion pruning", () => {
  engine.addWord({ word: "zyxwvutcustom", freq: 9500, category: "tech" });
  assert.equal(engine.suggest("zyxwv").suggestions[0].word, "zyxwvutcustom");
  const del = engine.deleteWord("zyxwvutcustom");
  assert.equal(del.deleted, true);
  assert.ok(del.prunedNodes >= 8);
});

test("10. 100% Pure English datasets (zero Hinglish/NSFW/non-ASCII tokens)", () => {
  assert.ok(dictionary.length >= 15000);
  assert.ok(moreDictionary.length >= 25000);
  assert.ok(Object.keys(bigrams).length >= 2000);
  assert.ok(Object.keys(trigrams).length >= 40);
  for (const w of ["theek", "bahut", "bhai", "hai", "aur", "kya", "porn", "xxx", "fuck", "shit"]) {
    assert.equal(engine.wordMap.has(w), false, `Unexpected blocked token in Core: ${w}`);
    assert.equal(engine.moreWordMap.has(w), false, `Unexpected blocked token in More: ${w}`);
  }
  assert.equal(isPureEnglishWord("hello123"), false);
  assert.equal(isPureEnglishWord("ठीक"), false);
  assert.equal(engine.addWord({ word: "ठीक" }), null);
});

test("13. Chained question & phrase prediction ('What movie is coming next')", () => {
  const s1 = engine.suggest("What ").suggestions.map((s) => s.display);
  assert.ok(s1.includes("is"), `Expected 'is' in 'What ', got ${s1}`);
  const s2 = engine.suggest("What movie ").suggestions.map((s) => s.display);
  assert.equal(s2[0], "is");
  const s3 = engine.suggest("What movie is ").suggestions.map((s) => s.display);
  assert.equal(s3[0], "coming");
  const s4 = engine.suggest("What movie is coming ").suggestions.map((s) => s.display);
  assert.equal(s4[0], "next");
});

test("11. 'More' database expansion returns deeper suggestions", () => {
  const compact = engine.suggest("arch", { limit: 4, includeMore: false });
  assert.equal(compact.suggestions.length, 4);
  assert.equal(compact.hasMore, true);

  const expanded = engine.suggest("arch", { limit: 12, includeMore: true });
  assert.ok(expanded.suggestions.length > 4);
});

test("12. Chrome extension site targeting defaults to All Sites (excluding code editors)", () => {
  const google = evaluateSite("www.google.com");
  assert.equal(google.allowed, true);

  const gmail = evaluateSite("mail.google.com");
  assert.equal(gmail.allowed, true);
  assert.equal(gmail.tone, "formal");

  const github = evaluateSite("github.com");
  assert.equal(github.allowed, true);
  assert.equal(github.tone, "tech");

  const vscode = evaluateSite("vscode.dev");
  assert.equal(vscode.allowed, false);
  assert.equal(vscode.reason, "code_editor");

  const paused = evaluateSite("mail.google.com", { enabled: true, siteMode: "all", pausedSites: ["mail.google.com"] });
  assert.equal(paused.allowed, false);
  assert.equal(paused.reason, "paused_site");
});

test("14. Articles, prompt trigrams, flow fallback & fast typos ('write a ', 'how do ', 'teh')", () => {
  const writeA = engine.suggest("write a ", { limit: 5, runBenchmark: false }).suggestions.map((s) => s.word);
  assert.ok(writeA.length >= 4 && writeA.includes("clear"), `Expected strong suggestions for 'write a ', got ${writeA}`);

  const howDo = engine.suggest("how do ", { limit: 5, runBenchmark: false }).suggestions.map((s) => s.display);
  assert.ok(howDo[0] === "I" || howDo[0] === "you", `Expected pronoun first for 'how do ', got ${howDo}`);

  const typo = engine.suggest("teh", { limit: 5, runBenchmark: false }).suggestions.map((s) => s.word);
  assert.ok(typo.includes("the"), `Expected fast transposition typo fix 'teh' -> 'the', got ${typo}`);

  const flow = engine.suggest("xyzzynonexistent ", { limit: 5, runBenchmark: false }).suggestions.map((s) => s.word);
  assert.ok(flow.length >= 4, `Expected fallback continuations after unseen word, got ${flow}`);

  // Cached hit should return identical result cleanly
  const hit1 = engine.suggest("explain the ", { limit: 5, runBenchmark: false });
  const hit2 = engine.suggest("explain the ", { limit: 5, runBenchmark: false });
  assert.deepEqual(hit1.suggestions.map((s) => s.word), hit2.suggestions.map((s) => s.word));
});

console.log(`\nSummary: ${passed}/14 tests passed.\n`);
