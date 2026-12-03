export class TrieNode {
  constructor(char = "") {
    this.char = char;
    this.children = new Map();
    this.entries = [];
    this.isEnd = false;
  }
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
    let node = this.root;
    for (const ch of norm) {
      let next = node.children.get(ch);
      if (!next) {
        next = new TrieNode(ch);
        node.children.set(ch, next);
        this.nodeCount += 1;
      }
      node = next;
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

  searchPrefix(prefix, { maxCollect = 80 } = {}) {
    const { node, trace } = this.findNode(prefix);
    if (!node) return { matches: [], trace };
    const matches = [];
    const queue = [node];
    let head = 0;
    let visited = trace.nodesVisited;
    while (head < queue.length && matches.length < maxCollect) {
      const curr = queue[head++];
      if (curr.isEnd) {
        for (const e of curr.entries) {
          matches.push(e);
          if (matches.length >= maxCollect) break;
        }
      }
      if (matches.length >= maxCollect) break;
      for (const child of curr.children.values()) {
        visited += 1;
        queue.push(child);
      }
    }
    trace.nodesVisited = visited;
    trace.branchChildren = Array.from(node.children.keys()).slice(0, 10);
    return { matches, trace };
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
        break;
      }
    }
    return { deleted: true, prunedNodes };
  }

  getStats() {
    const saved = Math.max(0, this.totalRawChars - (this.nodeCount - 1));
    const compressionPct = this.totalRawChars > 0 ? Number(((saved / this.totalRawChars) * 100).toFixed(1)) : 0;
    return { keyCount: this.keyCount, nodeCount: this.nodeCount, totalRawChars: this.totalRawChars, compressionPct };
  }
}

export function fuzzySearchTrie(trie, rawQuery, { maxEdits = null, maxResults = 10, maxVisited = 2500 } = {}) {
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
    let h = 0, budget = 14;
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
    if (dist <= allowed && depth >= qLen - allowed && matches.length < maxResults * 3) {
      collectSubtree(node, dist);
    }
    if (minVal <= allowed && depth < qLen + allowed + 3) {
      for (const [nCh, child] of node.children.entries()) {
        if (nodesVisited >= maxVisited) break;
        dfs(child, nCh, row, depth + 1);
      }
    }
  }

  for (const [ch, child] of trie.root.children.entries()) {
    if (nodesVisited >= maxVisited) break;
    dfs(child, ch, initRow, 1);
  }
  matches.sort((a, b) => a.distance - b.distance || b.entry.freq - a.entry.freq);
  return { matches: matches.slice(0, maxResults), nodesVisited };
}
