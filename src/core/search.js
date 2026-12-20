/** Cross-session full-text search index built from DSH session logs. */
import { textOf } from './messages.js'

export function buildSessionsIndex(sessions, eventsById) {
  const out = []
  for (const s of sessions) {
    const events = eventsById.get(s.id) ?? []
    const messages = []
    let title = ''
    let firstUser = ''
    for (const event of events) {
      const type = String(event?.type ?? '')
      const role = type === 'user/message' ? 'user' : type === 'assistant/message' ? 'assistant' : null
      if (!role) continue
      const data = event?.data ?? {}
      const text = textOf(data.message ?? data.text ?? data).trim()
      if (!text) continue
      const ts = normalizeTime(event?.time ?? data?.time ?? event?.timestamp)
      messages.push({ role, text, ts })
      if (role === 'user' && !firstUser) firstUser = text
    }
    title = clipLine(firstUser || messages[0]?.text || s.id, 80)
    out.push({ id: s.id, workspace: s.workspace ?? '', file: s.file ?? '', mtime: s.mtime ?? 0, title, messages })
  }
  out.sort((a, b) => b.mtime - a.mtime)
  return { version: 1, builtAt: Date.now(), sessions: out }
}

export function buildFromFiles(sessions, readEvents) {
  return { version: 1, builtAt: Date.now(), sessions }
}

export function normalizeTime(raw) {
  if (typeof raw === 'number') return raw
  if (typeof raw === 'string') {
    const t = Date.parse(raw)
    return Number.isNaN(t) ? 0 : t
  }
  return 0
}

export function clipLine(text, max = 80) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max)}…` : s
}

export function parseTerms(query) {
  const terms = []
  const re = /"([^"]+)"|(\S+)/g
  let m
  while ((m = re.exec(String(query ?? ''))) !== null) {
    const t = (m[1] ?? m[2] ?? '').trim().toLowerCase()
    if (t) terms.push(t)
  }
  return terms
}

export function makeSnippet(text, term, radius = 70) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  const idx = s.toLowerCase().indexOf(term.toLowerCase())
  if (idx < 0) return clipLine(s, radius * 2)
  const start = Math.max(0, idx - radius)
  const end = Math.min(s.length, idx + term.length + radius)
  return `${start > 0 ? '…' : ''}${s.slice(start, end)}${end < s.length ? '…' : ''}`
}

/**
 * Search the index. All terms must appear in the same message (AND); quoting a
 * phrase matches it literally. Filters: since/until (ms). Sorted by score then recency.
 */
export function searchIndex(index, query, options = {}) {
  const terms = parseTerms(query)
  const limit = Math.max(1, Math.min(50, Number(options.limit ?? 10)))
  const since = Number(options.since ?? 0) || 0
  const until = Number(options.until ?? 0) || 0
  if (!terms.length) return { query: String(query ?? ''), terms, total: 0, hits: [] }
  const hits = []
  for (const session of index?.sessions ?? []) {
    if (since || until) {
      const when = Number(session.mtime ?? 0)
      if (since && when < since) continue
      if (until && when > until) continue
    }
    const titleLower = String(session.title ?? '').toLowerCase()
    let bestPerSession = 0
    const sessionHits = []
    for (const msg of session.messages ?? []) {
      const lower = String(msg.text ?? '').toLowerCase()
      if (!terms.every((t) => lower.includes(t))) continue
      let score = 0
      for (const t of terms) {
        let count = 0
        let pos = lower.indexOf(t)
        while (pos >= 0 && count < 20) {
          count += 1
          pos = lower.indexOf(t, pos + t.length)
        }
        score += count
        if (titleLower.includes(t)) score += 2
      }
      if (msg.role === 'user') score += 1
      score += Math.min(3, terms.length)
      sessionHits.push({ sessionId: session.id, workspace: session.workspace, title: session.title, mtime: session.mtime, role: msg.role, ts: msg.ts, score, snippet: makeSnippet(msg.text, terms[0]) })
      if (score > bestPerSession) bestPerSession = score
    }
    sessionHits.sort((a, b) => b.score - a.score || (b.ts ?? 0) - (a.ts ?? 0))
    // recency bonus small
    const recency = session.mtime ? Math.min(2, Math.max(0, 1 - (Date.now() - session.mtime) / (30 * 86400 * 1000))) : 0
    for (const h of sessionHits.slice(0, 2)) hits.push({ ...h, score: h.score + recency })
  }
  hits.sort((a, b) => b.score - a.score || b.mtime - a.mtime)
  return { query: String(query ?? ''), terms, total: hits.length, hits: hits.slice(0, limit) }
}

export function renderResults(result, indexMeta) {
  const lines = [`## Chat Search: "${result.query}"`, '']
  if (indexMeta) lines.push(`Index: ${indexMeta.sessions} session(s), built ${new Date(indexMeta.builtAt).toISOString().slice(0, 16).replace('T', ' ')}`, '')
  if (!result.hits.length) {
    lines.push('No matches.', '', 'Tips: use fewer keywords, drop quotes, or run chat_search_reindex if sessions changed recently.')
    return lines.join('\n')
  }
  lines.push(`${result.total} hit(s) — showing ${result.hits.length}:`, '')
  result.hits.forEach((h, i) => {
    const date = h.mtime ? new Date(h.mtime).toISOString().slice(0, 16).replace('T', ' ') : '—'
    lines.push(`${i + 1}. **${clipLine(h.title || h.sessionId, 70)}** · \`${h.sessionId}\` · ${date} · ${h.role} · score ${h.score.toFixed(1)}`)
    lines.push(`   > ${h.snippet.replace(/\n/g, ' ')}`)
  })
  return lines.join('\n')
}