# 跨会话搜索 — 在全部历史会话里全文搜索

零配置 · 零密钥 · 离线可用 · 零依赖

- 搜索 `$DSH_HOME/sessions` 下所有工作区的全部会话，而不只是当前会话
- 多个关键词按 AND 匹配，双引号包裹即精确短语
- 相关性排序（词频 + 标题命中 + 新近度），每条命中给出片段、角色、会话 ID 与时间
- 日期筛选：`since` / `until`（YYYY-MM-DD、ISO 或毫秒时间戳）
- 本地索引存于 `<工作区>/.dsh/chat-search/index.json`，10 分钟内自动复用，老旧自动重建；也可用 `chat_search_reindex` 手动重建

DSH ≥ 0.2.0 · 任意模型 · 离线可用 · MIT

## 安装

```bash
dsh plugin --profile web add @liuhange/dsh-chat-search
```

然后问“我之前在哪聊过 docker compose”，或输入：

```text
/find docker compose
/find 周报 --since 2026-12-01
```

## 工具与命令

| 工具 | 作用 |
| --- | --- |
| `chat_search` | 查询（可选 `since`、`until`、`limit`）→ 带片段的相关性排序结果 |
| `chat_search_reindex` | 立即重建索引（默认 200 个会话，最多 1000） |
| `chat_search_stats` | 会话数、消息数、最早/最新会话、上次构建时间 |
| `/find <关键词> [--since YYYY-MM-DD] [--until YYYY-MM-DD]` | 命令行入口 |

## 说明

- `dsh` >= 0.2.2-rc.5 < 0.3.0，Node >= 20，MIT；零依赖、不联网；同时支持 `.jsonl` 与 `.jsonl.zstd` 会话日志
- 仅做子串匹配（不支持正则与拼写纠错）；历史非常多时首次建索引会稍慢，可用 `limit` 调整范围

---

如果它帮你省去了翻旧会话的时间，欢迎在 [github.com/liuhange789/dsh-chat-search](https://github.com/liuhange789/dsh-chat-search) 点一个 ⭐。

[English](./README.md)