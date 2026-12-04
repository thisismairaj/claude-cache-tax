'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { turnFromLine, scan } = require('../src/scan');

function line(id, ts, write, read, w1h = write, w5m = 0, extra = {}) {
  return JSON.stringify({
    type: 'assistant',
    timestamp: ts,
    message: {
      id,
      model: 'claude-test',
      content: [{ type: 'text', text: 'SECRET PROMPT TEXT' }],
      usage: {
        input_tokens: 3,
        cache_creation_input_tokens: write,
        cache_read_input_tokens: read,
        cache_creation: { ephemeral_1h_input_tokens: w1h, ephemeral_5m_input_tokens: w5m },
      },
    },
    ...extra,
  });
}

test('ignores user lines and broken JSON', () => {
  assert.strictEqual(turnFromLine('{not json'), null);
  assert.strictEqual(turnFromLine(JSON.stringify({ type: 'user', message: { content: 'hi' } })), null);
});

test('skips synthetic replies that never reached a model', () => {
  const l = JSON.parse(line('s', '2026-01-01T00:00:00Z', 0, 0));
  l.message.model = '<synthetic>';
  assert.strictEqual(turnFromLine(JSON.stringify(l)), null);
});

test('never keeps message text', () => {
  const t = turnFromLine(line('a', '2026-01-01T00:00:00Z', 10, 0));
  assert.ok(!JSON.stringify(t).includes('SECRET'));
});

test('buckets writes by the pause before each reply and drops repeated ids', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cct-'));
  fs.mkdirSync(path.join(dir, 'proj'));
  fs.writeFileSync(
    path.join(dir, 'proj', 's1.jsonl'),
    [
      line('m1', '2026-01-01T00:00:00Z', 1000, 0),
      line('m1', '2026-01-01T00:00:00Z', 1000, 0), // logged twice
      line('m2', '2026-01-01T00:00:30Z', 10, 1000),
      line('m3', '2026-01-01T00:03:30Z', 20, 1000, 0, 20),
      line('m4', '2026-01-01T00:13:30Z', 300, 700),
      line('m5', '2026-01-01T02:13:30Z', 1000, 0),
      JSON.stringify({ type: 'user', message: { content: 'next' } }),
    ].join('\n'),
  );
  const r = await scan(dir);
  assert.strictEqual(r.sessions, 1);
  assert.strictEqual(r.total.turns, 5);
  assert.strictEqual(r.total.write, 2330);
  assert.strictEqual(r.total.write5m, 20);
  assert.deepStrictEqual(r.firstTurns, { turns: 1, write: 1000 });
  assert.deepStrictEqual(
    r.buckets.map((b) => [b.turns, b.write]),
    [[1, 10], [1, 20], [1, 300], [1, 1000]],
  );
});

test('--days style filter keeps only recent replies', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cct-'));
  fs.writeFileSync(
    path.join(dir, 's.jsonl'),
    [line('a', '2020-01-01T00:00:00Z', 5, 0), line('b', '2030-01-01T00:00:00Z', 7, 0)].join('\n'),
  );
  const r = await scan(dir, { since: Date.parse('2025-01-01T00:00:00Z') });
  assert.strictEqual(r.total.turns, 1);
  assert.strictEqual(r.total.write, 7);
});
