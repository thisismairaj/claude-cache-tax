'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');

const BUCKETS = [
  { label: 'under 1 min', lo: 0, hi: 60 },
  { label: '1 to 5 min', lo: 60, hi: 300 },
  { label: '5 to 60 min', lo: 300, hi: 3600 },
  { label: 'over 60 min', lo: 3600, hi: Infinity },
];

function defaultDir() {
  const base = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(base, 'projects');
}

function listSessionFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSessionFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.jsonl')) out.push(full);
  }
  return out;
}

// Reads only the timestamp, model and usage numbers of each assistant turn.
// Prompts and replies are never read into the result.
function turnFromLine(line) {
  let d;
  try {
    d = JSON.parse(line);
  } catch {
    return null;
  }
  const m = d && d.type === 'assistant' ? d.message : null;
  const u = m && typeof m === 'object' ? m.usage : null;
  // Claude Code logs "<synthetic>" replies (interrupts, local errors) that never reached a model.
  if (!u || !d.timestamp || m.model === '<synthetic>') return null;
  const cc = u.cache_creation || {};
  return {
    id: m.id || null,
    at: Date.parse(d.timestamp),
    model: m.model || 'unknown',
    write: u.cache_creation_input_tokens || 0,
    read: u.cache_read_input_tokens || 0,
    input: u.input_tokens || 0,
    write1h: cc.ephemeral_1h_input_tokens || 0,
    write5m: cc.ephemeral_5m_input_tokens || 0,
  };
}

async function readSession(file) {
  const turns = [];
  const seen = new Set();
  const rl = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"usage"')) continue;
    const t = turnFromLine(line);
    if (!t || Number.isNaN(t.at)) continue;
    // A streamed reply can be logged more than once with the same message id.
    if (t.id) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
    }
    turns.push(t);
  }
  turns.sort((a, b) => a.at - b.at);
  let prev = null;
  for (const t of turns) {
    t.gap = prev === null ? null : (t.at - prev) / 1000;
    prev = t.at;
  }
  return turns;
}

function summarize(turns, { since = null } = {}) {
  const list = since ? turns.filter((t) => t.at >= since) : turns;
  const total = { turns: list.length, write: 0, read: 0, input: 0, write1h: 0, write5m: 0 };
  const buckets = BUCKETS.map((b) => ({ label: b.label, turns: 0, write: 0 }));
  const firstTurns = { turns: 0, write: 0 };
  const models = {};
  let first = Infinity;
  let last = -Infinity;
  for (const t of list) {
    total.write += t.write;
    total.read += t.read;
    total.input += t.input;
    total.write1h += t.write1h;
    total.write5m += t.write5m;
    first = Math.min(first, t.at);
    last = Math.max(last, t.at);
    const mm = (models[t.model] = models[t.model] || { turns: 0, write: 0, read: 0 });
    mm.turns += 1;
    mm.write += t.write;
    mm.read += t.read;
    if (t.gap === null) {
      firstTurns.turns += 1;
      firstTurns.write += t.write;
      continue;
    }
    const i = BUCKETS.findIndex((b) => t.gap >= b.lo && t.gap < b.hi);
    buckets[i].turns += 1;
    buckets[i].write += t.write;
  }
  return {
    from: list.length ? new Date(first).toISOString() : null,
    to: list.length ? new Date(last).toISOString() : null,
    total,
    firstTurns,
    buckets,
    models,
  };
}

async function scan(dir = defaultDir(), opts = {}) {
  if (!fs.existsSync(dir)) throw new Error(`No Claude Code sessions found at ${dir}`);
  const files = listSessionFiles(dir);
  const turns = [];
  for (const f of files) turns.push(...(await readSession(f)));
  return { dir, sessions: files.length, ...summarize(turns, opts) };
}

module.exports = { BUCKETS, defaultDir, listSessionFiles, turnFromLine, readSession, summarize, scan };
