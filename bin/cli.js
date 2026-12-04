#!/usr/bin/env node
'use strict';

const { scan, defaultDir } = require('../src/scan');

const HELP = `claude-cache-tax: see when your Claude Code prompt cache gets rebuilt

Usage: npx claude-cache-tax [options]

  --dir <path>    folder with Claude Code session logs (default: ${defaultDir()})
  --days <n>      only count the last n days
  --json          print the raw numbers as JSON
  -h, --help      show this help

Reads only timestamps, model names and token counts from the local session
logs. Nothing is sent anywhere.`;

function parseArgs(argv) {
  const opts = { dir: defaultDir(), days: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--dir') opts.dir = argv[++i];
    else if (a === '--days') opts.days = Number(argv[++i]);
    else throw new Error(`Unknown option: ${a}`);
  }
  if (opts.days !== null && !(opts.days > 0)) throw new Error('--days needs a positive number');
  return opts;
}

const pct = (part, whole) => (whole ? ((100 * part) / whole).toFixed(1) + '%' : '-');
const mtok = (n) => (n / 1e6).toFixed(1) + 'M';

function render(r) {
  const t = r.total;
  const lines = [];
  const days = r.from ? Math.max(1, Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86400e3)) : 0;
  lines.push(`Sessions: ${r.sessions}, replies: ${t.turns}, over ${days} days`);
  lines.push(`Cache writes: ${mtok(t.write)} tokens, cache reads: ${mtok(t.read)} tokens (${(t.read / (t.write || 1)).toFixed(0)} reads per write)`);
  lines.push(`Cache lifetime of the writes: 1 hour ${pct(t.write1h, t.write)}, 5 minutes ${pct(t.write5m, t.write)}`);
  lines.push('');
  lines.push('Where the cache writes happen, by the pause before the reply:');
  lines.push(`  ${'first reply of a session'.padEnd(26)} ${String(r.firstTurns.turns).padStart(7)} replies  ${pct(r.firstTurns.write, t.write).padStart(6)} of writes`);
  for (const b of r.buckets) {
    lines.push(`  ${('after ' + b.label).padEnd(26)} ${String(b.turns).padStart(7)} replies  ${pct(b.write, t.write).padStart(6)} of writes`);
  }
  lines.push('');
  lines.push('By model:');
  for (const [m, v] of Object.entries(r.models).sort((a, b) => b[1].write - a[1].write)) {
    lines.push(`  ${m.padEnd(26)} ${String(v.turns).padStart(7)} replies  writes ${mtok(v.write).padStart(7)}  reads ${mtok(v.read).padStart(8)}`);
  }
  return lines.join('\n');
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message + '\n\n' + HELP);
    process.exit(2);
  }
  if (opts.help) return console.log(HELP);
  const since = opts.days ? Date.now() - opts.days * 86400e3 : null;
  try {
    const r = await scan(opts.dir, { since });
    console.log(opts.json ? JSON.stringify(r, null, 2) : render(r));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

main();
