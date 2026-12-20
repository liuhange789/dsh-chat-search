# Chat Search — full-text search across every saved DSH session

No config. No API key. Offline. Zero dependencies.

- Search all sessions under `$DSH_HOME/sessions` (every workspace), not just the current one
- Keywords are AND-ed; wrap words in double quotes for an exact phrase
- Relevance ranking: term frequency + title match + recency; every hit shows a snippet, role, session id and time
- Date filters: `since` / `until` (YYYY-MM-DD or ISO or epoch ms)
- Local index in `<workspace>/.dsh/chat-search/index.json`, auto-built and refreshed every 10 minutes; force it with `chat_search_reindex`

DSH ≥ 0.2.0 · any model · works offline

## Install

```bash
dsh plugin --profile web add @liuhange/dsh-chat-search
```

Then ask "where did I discuss docker compose?" or run:

```text
/find docker compose
/find 周报 --since 2026-12-01
```

## Tools

| Tool | What it does |
| --- | --- |
| `chat_search` | query (+ optional `since`, `until`, `limit`) → ranked hits with snippets |
| `chat_search_reindex` | rebuild the index now (default 200 sessions, max 1000) |
| `chat_search_stats` | session count, message count, oldest/newest, last built |

## Commands

| Command | What it does |
| --- | --- |
| `/find <keywords> [--since YYYY-MM-DD] [--until YYYY-MM-DD]` | search from the command line |

## Compatibility

- `dsh` >= 0.2.2-rc.5 < 0.3.0, Node >= 20, MIT
- Zero dependencies, no network; reads both plain `.jsonl` and `.jsonl.zstd` session logs; substrings only (no regex, no typo tolerance)

## Limits

Indexing reads session logs locally; very large histories (thousands of sessions) take longer on first build — raise the window in `chat_search_reindex` with `limit`.

---

If Chat Search saved you from scrolling old threads, a ⭐ on [github.com/liuhange789/dsh-chat-search](https://github.com/liuhange789/dsh-chat-search) helps others find it.

[中文说明](./README.zh.md)