import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const DICT_PATH = path.join(DATA_DIR, "dictionary.json");
const BIGRAM_PATH = path.join(DATA_DIR, "bigrams.json");

if (process.argv.includes("--if-missing") && fs.existsSync(DICT_PATH) && fs.existsSync(BIGRAM_PATH)) {
  process.exit(0);
}

fs.mkdirSync(DATA_DIR, { recursive: true });

const CURATED_EN = [
  ["algorithm", 9650, "tech", "neutral"], ["algorithms", 9150, "tech", "neutral"], ["algorithmic", 8550, "tech", "neutral"],
  ["autocomplete", 9750, "tech", "neutral"], ["autocompletion", 8650, "tech", "neutral"], ["automatic", 8850, "general", "neutral"],
  ["automatically", 8750, "general", "neutral"], ["automation", 8650, "tech", "neutral"], ["architecture", 8850, "tech", "formal"],
  ["application", 9050, "tech", "neutral"], ["assignment", 8850, "general", "formal"], ["attached", 8750, "general", "formal"],
  ["appreciate", 8700, "general", "formal"], ["available", 8900, "general", "formal"], ["benchmark", 8950, "tech", "neutral"],
  ["backend", 8850, "tech", "neutral"], ["confirm", 8750, "general", "formal"], ["confirmation", 8500, "general", "formal"],
  ["database", 9150, "tech", "neutral"], ["developer", 9150, "tech", "neutral"], ["dictionary", 8950, "general", "neutral"],
  ["deadline", 8750, "general", "formal"], ["document", 8900, "general", "formal"], ["documentation", 8750, "tech", "formal"],
  ["engine", 9150, "tech", "neutral"], ["engineering", 8950, "tech", "neutral"], ["excellent", 8750, "general", "formal"],
  ["feedback", 8800, "general", "formal"], ["frontend", 8850, "tech", "neutral"], ["github", 9100, "tech", "neutral"],
  ["hackathon", 9200, "tech", "neutral"], ["implementation", 8750, "tech", "formal"], ["javascript", 9250, "tech", "neutral"],
  ["latency", 8950, "tech", "neutral"], ["levenshtein", 8650, "tech", "neutral"], ["meeting", 9100, "general", "formal"],
  ["optimization", 8700, "tech", "formal"], ["performance", 8950, "tech", "formal"], ["please", 9350, "general", "formal"],
  ["prefix", 9100, "tech", "neutral"], ["presentation", 8850, "general", "formal"], ["project", 9300, "general", "neutral"],
  ["python", 9150, "tech", "neutral"], ["ranking", 9050, "tech", "neutral"], ["regarding", 8950, "general", "formal"],
  ["regards", 9000, "general", "formal"], ["schedule", 8850, "general", "formal"], ["sincerely", 8750, "general", "formal"],
  ["software", 9100, "tech", "neutral"], ["sqlite", 8700, "tech", "neutral"], ["suggestions", 9150, "general", "neutral"],
  ["thanks", 9300, "general", "neutral"], ["tomorrow", 9200, "general", "neutral"], ["trie", 9350, "tech", "neutral"],
  ["typescript", 9100, "tech", "neutral"], ["welcome", 8800, "general", "formal"], ["yesterday", 8600, "general", "neutral"],
];

const BIGRAMS = {
  hello: [["everyone", 96], ["there", 92], ["world", 88], ["team", 86], ["friends", 80]],
  good: [["morning", 98], ["evening", 94], ["night", 90], ["afternoon", 88], ["luck", 86], ["work", 84], ["idea", 80]],
  thank: [["you", 99]],
  thanks: [["for", 96], ["so", 90], ["everyone", 84], ["again", 82]],
  please: [["let", 95], ["find", 92], ["check", 88], ["confirm", 86], ["send", 84], ["review", 82], ["share", 80]],
  looking: [["forward", 98], ["for", 90], ["into", 84], ["at", 80]],
  forward: [["to", 98]],
  let: [["me", 96], ["us", 92], ["them", 72]],
  see: [["you", 98], ["if", 82], ["what", 78]],
  you: [["soon", 92], ["tomorrow", 90], ["later", 86], ["know", 84], ["can", 82]],
  how: [["are", 98], ["is", 90], ["do", 88], ["to", 86], ["about", 82]],
  what: [["is", 96], ["are", 90], ["do", 86], ["time", 84], ["about", 82]],
  best: [["regards", 98], ["wishes", 92], ["practices", 88]],
  kind: [["regards", 98], ["of", 86]],
  warm: [["regards", 98], ["welcome", 86]],
  attached: [["is", 94], ["please", 90], ["document", 86], ["file", 84]],
  sounds: [["good", 96], ["great", 94], ["awesome", 86]],
  nice: [["to", 96], ["work", 86], ["meeting", 84]],
  working: [["on", 96], ["with", 88], ["from", 86]],
  autocomplete: [["engine", 98], ["system", 90], ["suggestions", 86], ["algorithm", 84]],
  data: [["structures", 96], ["science", 92], ["pipeline", 86]],
  machine: [["learning", 98]],
  artificial: [["intelligence", 98]],
  my: [["name", 96], ["email", 90], ["college", 88], ["project", 86], ["github", 84]],
  name: [["is", 98]],
};

async function main() {
  const map = new Map();
  try {
    console.log("Fetching Google 10,000 English frequency dataset...");
    const resp = await fetch("https://raw.githubusercontent.com/first20hours/google-10000-english/master/google-10000-english-no-swears.txt");
    if (resp.ok) {
      const lines = (await resp.text()).split(/\r?\n/).map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2);
      lines.forEach((word, i) => {
        const freq = Math.max(80, Math.round(9400 - (i / lines.length) * 9000));
        map.set(word, { word, freq, category: "general", tone: "neutral" });
      });
      console.log(`Loaded ${lines.length.toLocaleString()} English words.`);
    }
  } catch (err) {
    console.warn("Offline mode: using curated starter English vocabulary.", err.message);
  }

  for (const [word, freq, category, tone] of CURATED_EN) {
    map.set(word, { word, freq, category, tone });
  }

  const dictionary = Array.from(map.values()).sort((a, b) => b.freq - a.freq);
  fs.writeFileSync(DICT_PATH, JSON.stringify(dictionary), "utf-8");
  fs.writeFileSync(BIGRAM_PATH, JSON.stringify(BIGRAMS), "utf-8");
  console.log(`Seeded English-only dictionary (${dictionary.length.toLocaleString()} words) and bigrams.`);
}

main();
