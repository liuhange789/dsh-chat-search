import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply, inject, name, parseDateBound } from '../src/index.js'
import { buildSessionsIndex, makeSnippet, parseTerms, renderResults, searchIndex } from '../src/core/search.js'

function mockCtx() {
  const tools = new Map()
  const commands = new Map()
  return {
    tools,
    commands,
    ctx: {
      log() {},
      tools: { register: (d) => { tools.set(d.name, d); return () => tools.delete(d.name) } },
      commands: { register: (d) => { commands.set(d.name, d); return () => commands.delete(d.name) } },
    },
  }
}

test('plugin contract: 3 tools + 1 command', () => {
  const { ctx, tools, commands } = mockCtx()
  const dispose = apply(ctx)
  assert.equal(name, 'dsh-chat-search')
  assert.deepEqual([...inject].sort(), ['commands', 'tools'])
  assert.deepEqual([...tools.keys()].sort(), ['chat_search', 'chat_search_reindex', 'chat_search_stats'])
  assert.deepEqual([...commands.keys()], ['find'])
  dispose()
  assert.equal(tools.size, 0)
})

test('parseTerms, snippet, parseDateBound', () => {
  assert.deepEqual(parseTerms('周报 "weekly report" 模板'), ['周报', 'weekly report', '模板'])
  assert.ok(makeSnippet('a'.repeat(100) + 'needle' + 'b'.repeat(100), 'needle', 10).includes('needle'))
  assert.equal(parseDateBound(''), 0)
  const t = parseDateBound('2026-12-18', false)
  assert.equal(new Date(t).getFullYear(), 2026)
  assert.ok(parseDateBound('2026-12-18', true) > t)
})

test('searchIndex AND semantics, ranking, filters and rendering', () => {
  const now = Date.now()
  const index = buildSessionsIndex(
    [
      { id: 's1', workspace: 'ws', mtime: now - 1000 },
      { id: 's2', workspace: 'ws', mtime: now - 86400 * 1000 * 40 },
    ],
    new Map([
      ['s1', [
        { type: 'user/message', time: now - 2000, data: { text: '帮我写一份周报，包含本周完成事项' } },
        { type: 'assistant/message', time: now - 1000, data: { message: { content: '好的，以下是周报草稿：周报要点…' } } },
      ]],
      ['s2', [
        { type: 'user/message', time: now - 86400 * 1000 * 40, data: { text: '旧的周报讨论' } },
      ]],
    ]),
  )
  assert.equal(index.sessions.length, 2)
  assert.match(index.sessions.find((s) => s.id === 's1').title, /周报/)
  const r = searchIndex(index, '周报')
  assert.equal(r.total, 3)
  assert.equal(r.hits[0].sessionId, 's1')
  const both = searchIndex(index, '周报 草稿')
  assert.equal(both.hits.length, 1)
  assert.equal(both.hits[0].role, 'assistant')
  const filtered = searchIndex(index, '周报', { since: now - 86400 * 1000 * 7 })
  assert.ok(filtered.hits.every((h) => h.sessionId === 's1'))
  const old = searchIndex(index, '周报', { until: now - 86400 * 1000 * 30 })
  assert.ok(old.hits.every((h) => h.sessionId === 's2'))
  const text = renderResults(r, { sessions: 2, builtAt: now })
  assert.match(text, /Chat Search/)
  assert.match(text, /s1/)
  assert.match(renderResults(searchIndex(index, '不存在的词'), null), /No matches/)
})

test('tools + command work end to end against a fake DSH_HOME', async () => {
  const { ctx, tools, commands } = mockCtx()
  apply(ctx)
  const home = await mkdtemp(path.join(os.tmpdir(), 'dshhome-'))
  const ws = await mkdtemp(path.join(os.tmpdir(), 'csws-'))
  const oldHome = process.env.DSH_HOME
  try {
    const dir = path.join(home, 'sessions', '--proj--', 'session-aaa')
    await mkdir(dir, { recursive: true })
    const lines = [
      { type: 'turn/start', time: Date.now() - 3000 },
      { type: 'user/message', time: Date.now() - 2000, data: { text: '帮我找一下之前聊过的 docker 部署方案' } },
      { type: 'assistant/message', time: Date.now() - 1000, data: { message: { content: '之前我们讨论过 docker compose 部署，用 8080 端口。' } } },
    ]
    await writeFile(path.join(dir, 'session.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'), 'utf8')
    process.env.DSH_HOME = home
    const exec = { agent: { workspace: { path: ws } } }
    const re = await tools.get('chat_search_reindex').execute({}, exec)
    assert.match(re, /Indexed 1 session\(s\), 2 message\(s\)/)
    const stats = await tools.get('chat_search_stats').execute({}, exec)
    assert.match(stats, /sessions: 1/)
    const hit = await tools.get('chat_search').execute({ query: 'docker' }, exec)
    assert.match(hit, /2 hit\(s\)/)
    assert.match(hit, /session-aaa/)
    const miss = await tools.get('chat_search').execute({ query: 'docker', since: '2099-01-01' }, exec)
    assert.match(miss, /No matches/)
    const cmd = await commands.get('find').handler({ rawInput: 'docker --since 2000-01-01' })
    assert.equal(cmd.kind, 'success')
    assert.match(cmd.text, /docker/)
  } finally {
    process.env.DSH_HOME = oldHome
    await rm(home, { recursive: true, force: true })
    await rm(ws, { recursive: true, force: true })
  }
})