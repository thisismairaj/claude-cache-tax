# claude-cache-tax

See when your Claude Code prompt cache gets rebuilt.

Every reply in Claude Code either reads the cached conversation (cheap) or writes it again (the expensive part). This tool reads your local Claude Code session logs and shows where those cache writes come from: the first reply of a session, quick back-and-forth, or coming back after a pause long enough for the cache to expire.

```
npx claude-cache-tax
```

```
Sessions: 430, replies: 47766, from 2026-09-25 to 2026-12-04
Cache writes: 236.4M tokens, cache reads: 15232.2M tokens (64 reads per write)
Cache lifetime of the writes: 1 hour 74.4%, 5 minutes 25.6%

Where the cache writes happen, by the pause before the reply:
  first reply of a session       426 replies    5.9% of writes
  after under 1 min            40892 replies   34.1% of writes
  after 1 to 5 min              4702 replies    6.5% of writes
  after 5 to 60 min             1362 replies    7.8% of writes
  after over 60 min              384 replies   45.8% of writes
```

(That is my own output. Under 1% of replies came after a pause of more than an hour, and they caused almost half of all cache writes.)

## Options

| Option | What it does |
| --- | --- |
| `--dir <path>` | Folder with the session logs. Default: `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`). |
| `--days <n>` | Only count the last n days. |
| `--json` | Print the raw numbers as JSON. |

## Privacy

It reads only the timestamp, model name and token counts of each reply. Prompts, replies and file contents are never read into the results, and nothing leaves your machine. No dependencies.

## How it counts

- One row per assistant reply; a reply logged twice with the same message id is counted once.
- The pause is the time since the previous reply in the same session file. Subagent logs are separate files, so their first reply counts as a session start.
- "Cache lifetime" comes from the `ephemeral_1h_input_tokens` and `ephemeral_5m_input_tokens` fields Claude Code records for each write.

## What it does not do

- It does not price anything. Token prices and cache multipliers change; multiply the token counts by your plan's prices yourself.
- It cannot see requests made outside Claude Code (the API, other tools).

MIT licensed.
