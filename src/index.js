import path from 'node:path'
import { createLogger, registerCommand, registerTool, workspacePath } from './kit/host.js'
import { JsonStore } from './kit/store.js'
import { listSessions, readSessionEvents } from './kit/sessionlog.js'
import { buildSessionsIndex, parseTerms, renderResults, searchIndex } from './core/search.js'

export const name = 'dsh-chat-search'
export const inject = ['commands', 'tools']

const INDEX_REL = '.dsh/chat-search/index.json'

export function parseDateBound(value, endOfDay = false) {
  if (value === undefined || value === null || value === '') return 0
  if (typeof value === 'number') return value
  const s = String(value).trim()
  if (/^\d+$/.test(s)) return Number(s)
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0)
    return d.getTime()
  }
  const t = Date.parse(s)
  return Number.isNaN(t) ? 0 : t
}

async function reindex(workspace, limit = 200) {
  const sessions = await listSessions(process.env, { limit })
  const eventsById = new Map()
  for (const s of sessions) {
    try {
      eventsById.set(s.id, await readSessionEvents(s.file))
    } catch {
      eventsById.set(s.id, [])
    }
  }
  const index = buildSessionsIndex(sessions, eventsById)
  const store = new JsonStore(path.join(workspace, INDEX_REL), { version: 1, builtAt: 0, sessions: [] })
  await store.save(index)
  return index
}

async function loadIndex(workspace, maxAgeMs = 10 * 60 * 1000) {
  const store = new JsonStore(path.join(workspace, INDEX_REL), { version: 1, builtAt: 0, sessions: [] })
  let index = null
  try {
    index = await store.load()
  } catch {
    index = null
  }
  if (!index || !index.builtAt || !Array.isArray(index.sessions) || Date.now() - index.builtAt > maxAgeMs) {
    index = await reindex(workspace)
    return { index, rebuilt: true }
  }
  return { index, rebuilt: false }
}

export function apply(ctx) {
  const log = createLogger(ctx, name)
  const disposers = []

  disposers.push(
    registerTool(ctx, {
      name: 'chat_search',
      description:
        'Full-text search across all saved DSH chat sessions (all workspaces under $DSH_HOME/sessions). Keyword AND search with quoted phrases, relevance ranking (term frequency + title match + recency), highlighted snippets, and since/until date filters (YYYY-MM-DD or ISO). Auto-builds and refreshes a local index in <workspace>/.dsh/chat-search/index.json.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['query'],
        properties: {
          query: { type: 'string', description: 'Keywords separated by spaces (AND); wrap in double quotes for an exact phrase' },
          since: { type: 'string', description: 'Only sessions on/after this date (YYYY-MM-DD) or epoch ms' },
          until: { type: 'string', description: 'Only sessions on/before this date (YYYY-MM-DD) or epoch ms' },
          limit: { type: 'number', description: 'Max hits (default 10, max 50)' },
        },
      },
      async execute(args, exec) {
        const ws = workspacePath(exec)
        const { index, rebuilt } = await loadIndex(ws)
        const result = searchIndex(index, args.query, {
          since: parseDateBound(args.since, false),
          until: parseDateBound(args.until, true),
          limit: args.limit,
        })
        const meta = { sessions: index.sessions.length, builtAt: index.builtAt }
        log.info(`chat_search "${args.query}" → ${result.total} hit(s)${rebuilt ? ' (index rebuilt)' : ''}`)
        return renderResults(result, meta)
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'chat_search_reindex',
      description: 'Rebuild the local cross-session search index from $DSH_HOME/sessions now (use after many new chats).',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: { limit: { type: 'number', description: 'Max sessions to index (default 200, max 1000)' } },
      },
      async execute(args, exec) {
        const limit = Math.max(1, Math.min(1000, Number(args.limit ?? 200)))
        const index = await reindex(workspacePath(exec), limit)
        const messages = index.sessions.reduce((n, s) => n + s.messages.length, 0)
        return `Indexed ${index.sessions.length} session(s), ${messages} message(s). Saved to .dsh/chat-search/index.json.`
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'chat_search_stats',
      description: 'Show what the local chat-search index contains: session count, message count, oldest/newest session time.',
      parameters: { type: 'object', additionalProperties: false, properties: {} },
      async execute(_args, exec) {
        const { index } = await loadIndex(workspacePath(exec))
        const msgs = index.sessions.reduce((n, s) => n + s.messages.length, 0)
        const times = index.sessions.map((s) => s.mtime).filter(Boolean)
        const fmt = (t) => (t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') : '—')
        return [
          '## Chat Search index',
          `- sessions: ${index.sessions.length}`,
          `- messages: ${msgs}`,
          `- newest session: ${fmt(Math.max(0, ...times))}`,
          `- oldest session: ${fmt(times.length ? Math.min(...times) : 0)}`,
          `- built: ${fmt(index.builtAt)}`,
        ].join('\n')
      },
    }),
  )

  disposers.push(
    registerCommand(ctx, {
      name: 'find',
      description: 'Chat Search: /find <keywords>  (searches all DSH sessions)',
      input: '<keywords> | --since YYYY-MM-DD | --until YYYY-MM-DD',
      handler: async (raw, invocation) => {
        const inv = typeof raw === 'string' ? invocation ?? {} : raw ?? {}
        const input = String(typeof raw === 'string' ? raw : raw?.rawInput ?? '').trim()
        if (!input) throw new Error('Usage: /find 周报 模板')
        let since = ''
        let until = ''
        let rest = input
        rest = rest.replace(/--since\s+(\S+)/, (_m, v) => {
          since = v
          return ''
        })
        rest = rest.replace(/--until\s+(\S+)/, (_m, v) => {
          until = v
          return ''
        })
        const query = rest.trim()
        const { index } = await loadIndex(workspacePath(inv))
        const result = searchIndex(index, query, { since: parseDateBound(since), until: parseDateBound(until), limit: 8 })
        return renderResults(result, { sessions: index.sessions.length, builtAt: index.builtAt })
      },
    }),
  )

  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // best effort
      }
    }
  }
}