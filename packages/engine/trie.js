export class TrieNode {
  constructor(char = "") {
    this.char = char;
    this.children = new Map();
    this.entries = [];
    this.isEnd = false;
    this.maxFreq = 0;
  }
}

class MaxHeap {
  constructor() {
    this.data = [];
  }
  get size() {
    return this.data.length;
  }
  push(node) {
    const a = this.data;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].maxFreq >= a[i].maxFreq) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.data;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && a[l].maxFreq > a[best].maxFreq) best = l;
        if (r < n && a[r].maxFreq > a[best].maxFreq) best = r;
        if (best === i) break;
        [a[i], a[best]] = [a[best], a[i]];
        i = best;
      }
    }
    return top;
  }
}

function recomputeNodeMaxFreq(node) {
  let max = 0;
  for (const e of node.entries) {
    if ((e.freq || 0) > max) max = e.freq || 0;
  }
  for (const ch of node.children.values()) {
    if (ch.maxFreq > max) max = ch.maxFreq;
  }
  node.maxFreq = max;
}

export class PrefixTrie {
  constructor() {
    this.root = new TrieNode("");
    this.nodeCount = 1;
    this.keyCount = 0;
    this.totalRawChars = 0;
  }

  insert(key, entry) {
    if (!key) return false;
    const norm = key.toLowerCase();
    const freq = Number(entry?.freq || 100);
    let node = this.root;
    if (freq > node.maxFreq) node.maxFreq = freq;
    for (const ch of norm) {
      let next = node.children.get(ch);
      if (!next) {
        next = new TrieNode(ch);
        node.children.set(ch, next);
        this.nodeCount += 1;
      }
      node = next;
      if (freq > node.maxFreq) node.maxFreq = freq;
    }
    const idx = node.entries.findIndex((e) => e.word === entry.word);
    if (idx >= 0) {
      node.entries[idx] = entry;
      return false;
    }
    node.isEnd = true;
    node.entries.push(entry);
    this.keyCount += 1;
    this.totalRawChars += norm.length;
    return true;
  }

  findNode(prefix) {
    const norm = (prefix || "").toLowerCase();
    let node = this.root;
    const path = ["root"];
    let nodesVisited = 1;
    for (const ch of norm) {
      const next = node.children.get(ch);
      if (!next) {
        return { node: null, trace: { prefix: norm, path, matchedDepth: path.length - 1, nodesVisited, foundPrefix: false } };
      }
      node = next;
      path.push(ch);
      nodesVisited += 1;
    }
    return { node, trace: { prefix: norm, path, matchedDepth: norm.length, nodesVisited, foundPrefix: true } };
  }

  searchPrefix(prefix, { maxCollect = 60, maxVisited = 450 } = {}) {
    const { node, trace } = this.findNode(prefix);
    if (!node) return { matches: [], trace };
    const matches = [];
    const heap = new MaxHeap();
    heap.push(node);
    let visited = trace.nodesVisited;
    let steps = 0;

    while (heap.size > 0 && matches.length < maxCollect && steps < maxVisited) {
      const curr = heap.pop();
      steps += 1;
      if (curr.isEnd) {
        for (const e of curr.entries) {
          matches.push(e);
          if (matches.length >= maxCollect) break;
        }
      }
      if (matches.length >= maxCollect) break;
      for (const child of curr.children.values()) {
        visited += 1;
        heap.push(child);
      }
    }

    trace.nodesVisited = visited;
    trace.branchChildren = Array.from(node.children.values())
      .sort((a, b) => b.maxFreq - a.maxFreq)
      .map((c) => c.char)
      .slice(0, 10);
    return { matches, trace };
  }

  /** Propagate a boosted frequency along an inserted word's Trie path so MaxHeap respects learning. */
  updateFreq(key, newFreq) {
    if (!key) return false;
    const norm = key.toLowerCase();
    const freq = Number(newFreq || 0);
    let node = this.root;
    if (freq > node.maxFreq) node.maxFreq = freq;
    for (const ch of norm) {
      const next = node.children.get(ch);
      if (!next) return false;
      node = next;
      if (freq > node.maxFreq) node.maxFreq = freq;
    }
    return node.isEnd;
  }

  delete(key, wordToMatch = null) {
    if (!key) return { deleted: false, prunedNodes: 0 };
    const norm = key.toLowerCase();
    const target = (wordToMatch || norm).toLowerCase();
    const stack = [];
    let node = this.root;
    for (const ch of norm) {
      const next = node.children.get(ch);
      if (!next) return { deleted: false, prunedNodes: 0 };
      stack.push({ parent: node, ch, node: next });
      node = next;
    }
    const idx = node.entries.findIndex((e) => e.word === target);
    if (idx === -1) return { deleted: false, prunedNodes: 0 };
    node.entries.splice(idx, 1);
    if (node.entries.length === 0) node.isEnd = false;
    this.keyCount = Math.max(0, this.keyCount - 1);
    this.totalRawChars = Math.max(0, this.totalRawChars - norm.length);

    let prunedNodes = 0;
    for (let i = stack.length - 1; i >= 0; i--) {
      const { parent, ch, node: curr } = stack[i];
      if (!curr.isEnd && curr.children.size === 0) {
        parent.children.delete(ch);
        this.nodeCount = Math.max(1, this.nodeCount - 1);
        prunedNodes += 1;
      } else {
        recomputeNodeMaxFreq(curr);
      }
    }
    recomputeNodeMaxFreq(this.root);
    return { deleted: true, prunedNodes };
  }

  getStats() {
    const saved = Math.max(0, this.totalRawChars - (this.nodeCount - 1));
    const compressionPct = this.totalRawChars > 0 ? Number(((saved / this.totalRawChars) * 100).toFixed(1)) : 0;
    return { keyCount: this.keyCount, nodeCount: this.nodeCount, totalRawChars: this.totalRawChars, compressionPct };
  }
}

export function fuzzySearchTrie(trie, rawQuery, { maxEdits = null, maxResults = 10, maxVisited = 900 } = {}) {
  const query = (rawQuery || "").toLowerCase().trim();
  if (query.length < 2) return { matches: [], nodesVisited: 0 };
  const allowed = maxEdits ?? (query.length <= 4 ? 1 : 2);
  const qLen = query.length;
  const initRow = Array.from({ length: qLen + 1 }, (_, i) => i);
  const matches = [];
  const seen = new Set();
  let nodesVisited = 0;

  function collectSubtree(startNode, dist) {
    const q = [startNode];
    let h = 0, budget = 10;
    while (h < q.length && budget-- > 0) {
      const n = q[h++];
      if (n.isEnd) {
        for (const entry of n.entries) {
          if (!seen.has(entry.word)) {
            seen.add(entry.word);
            matches.push({ entry, distance: dist });
          }
        }
      }
      for (const c of n.children.values()) q.push(c);
    }
  }

  function dfs(node, ch, prevRow, depth) {
    if (nodesVisited >= maxVisited) return;
    nodesVisited += 1;
    const row = new Array(qLen + 1);
    row[0] = prevRow[0] + 1;
    let minVal = row[0];
    for (let c = 1; c <= qLen; c++) {
      const best = Math.min(row[c - 1] + 1, prevRow[c] + 1, query[c - 1] === ch ? prevRow[c - 1] : prevRow[c - 1] + 1);
      row[c] = best;
      if (best < minVal) minVal = best;
    }
    const dist = row[qLen];
    if (dist <= allowed && node.isEnd) {
      for (const entry of node.entries) {
        if (!seen.has(entry.word)) {
          seen.add(entry.word);
          matches.push({ entry, distance: dist });
        }
      }
    }
    if (dist <= allowed && depth >= qLen - allowed && matches.length < maxResults * 2) {
      collectSubtree(node, dist);
    }
    if (minVal <= allowed && depth < qLen + allowed + 2) {
      for (const [nCh, child] of node.children.entries()) {
        if (nodesVisited >= maxVisited) break;
        dfs(child, nCh, row, depth + 1);
      }
    }
  }

  const firstCh = query[0];
  const rootEntries = Array.from(trie.root.children.entries()).sort(([a], [b]) => {
    if (a === firstCh) return -1;
    if (b === firstCh) return 1;
    return 0;
  });
  for (const [ch, child] of rootEntries) {
    if (nodesVisited >= maxVisited) break;
    dfs(child, ch, initRow, 1);
  }
  matches.sort((a, b) => a.distance - b.distance || b.entry.freq - a.entry.freq);
  return { matches: matches.slice(0, maxResults), nodesVisited };
}
