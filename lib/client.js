// Generated from src/client.js by scripts/build.mjs; do not edit.
;(function () {
  const registry = window.__ModuleLoader__
  if (registry === undefined || typeof registry.load !== 'function') {
    console.error('@liuhange/dsh-chat-search: window.__ModuleLoader__ is unavailable')
    return
  }
  registry.load({
    id: '@liuhange/dsh-chat-search',
    factory: function (require) {
      var module = { exports: {} }
      var exports = module.exports
/**
 * Browser half: a search box in the Session header that finds text in the
 * messages already on screen. It walks the rendered chat instead of the log, so
 * results are exactly what you can see, and Enter jumps to the next hit.
 */
const React = require('react')

const h = React.createElement

const MESSAGE_SELECTORS = [
  '[data-slot="conversation.chat"] [data-message-role]',
  '[data-message-role]',
  '[data-slot="conversation.chat"] [data-role]',
]

const chipStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  height: '24px',
  padding: '0 8px',
  borderRadius: '6px',
  border: 'none',
  background: 'var(--dsw-alias-surface-2, rgba(127,127,127,0.12))',
  color: 'var(--dsw-alias-text-secondary, inherit)',
  fontSize: '12px',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

const panelStyle = {
  position: 'absolute',
  top: '30px',
  right: '0',
  zIndex: 40,
  width: '360px',
  padding: '8px',
  borderRadius: '10px',
  border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.25))',
  background: 'var(--dsw-alias-surface-1, Canvas)',
  boxShadow: '0 10px 28px rgba(0,0,0,0.20)',
  fontSize: '12px',
}

/** Every rendered message node, plus a short label for its role. */
function messageNodes() {
  for (const selector of MESSAGE_SELECTORS) {
    const found = [...document.querySelectorAll(selector)]
    if (found.length > 0) return found
  }
  return []
}

/** Search the visible transcript; returns hits with node refs and snippets. */
function searchVisible(query) {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return []
  const hits = []
  for (const node of messageNodes()) {
    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
    const index = text.toLowerCase().indexOf(needle)
    if (index < 0) continue
    const role = node.getAttribute('data-message-role') ?? node.getAttribute('data-role') ?? ''
    const start = Math.max(0, index - 40)
    const end = Math.min(text.length, index + needle.length + 60)
    hits.push({
      node,
      role,
      snippet: `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`,
    })
    if (hits.length >= 50) break
  }
  return hits
}

function ChatSearch() {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const [hits, setHits] = React.useState([])
  const inputRef = React.useRef(null)

  React.useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
  }, [open])
  React.useEffect(() => {
    if (!open) return undefined
    const close = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-dsh-chat-search]')) return
      setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  React.useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  React.useEffect(() => {
    if (!open) return
    setHits(searchVisible(query))
  }, [query, open])

  const jump = (hit) => {
    hit.node.scrollIntoView({ behavior: 'smooth', block: 'center' })
    hit.node.animate?.(
      [{ outline: '2px solid #ffd666' }, { outline: '2px solid transparent' }],
      { duration: 1200 },
    )
  }

  return h('span', { 'data-dsh-chat-search': '', style: { position: 'relative', display: 'inline-block' } },
    h('button', { type: 'button', title: 'Search this conversation (Ctrl+K)', style: chipStyle, onClick: () => setOpen((v) => !v) }, '🔍'),
    open
      ? h('div', { style: panelStyle },
        h('input', {
          ref: inputRef,
          value: query,
          placeholder: '在当前会话里搜索…',
          onChange: (event) => setQuery(event.target.value),
          onKeyDown: (event) => {
            if (event.key === 'Enter' && hits[0]) jump(hits[0])
            if (event.key === 'Escape') setOpen(false)
          },
          style: {
            width: '100%',
            padding: '5px 7px',
            borderRadius: '6px',
            border: '1px solid var(--dsw-alias-border, rgba(127,127,127,0.3))',
            background: 'transparent',
            color: 'inherit',
            fontSize: '12px',
          },
        }),
        h('div', { style: { padding: '4px 2px', fontSize: '11px', opacity: 0.65 } },
          query ? `${hits.length} 条命中${hits.length >= 50 ? '（已截断）' : ''}` : '输入关键词，回车跳到第一条'),
        h('div', { style: { maxHeight: '240px', overflowY: 'auto' } },
          hits.map((hit, index) => h('button', {
            key: `${hit.role}-${index}`,
            type: 'button',
            onClick: () => jump(hit),
            style: {
              display: 'block',
              width: '100%',
              padding: '5px 6px',
              border: 'none',
              borderRadius: '6px',
              background: 'transparent',
              color: 'inherit',
              fontSize: '12px',
              textAlign: 'left',
              cursor: 'pointer',
            },
          },
          h('span', { style: { opacity: 0.55, marginRight: '4px' } }, hit.role === 'user' ? '你' : '助手'),
          hit.snippet))))
      : null)
}

module.exports = {
  name: 'chat-search',
  inject: ['slots'],
  internals: { messageNodes, searchVisible },
  apply(ctx) {
    ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
      name: 'conversation.session.header.actions',
      id: 'chat-search',
      order: 8,
      inject: () => ({}),
    }, ChatSearch))
  },
}

      return module.exports
    },
  })
})()
