/** Minimal text extractor shared with the DSH session event shape. */
export function textOf(message) {
  if (typeof message === 'string') return message
  if (Array.isArray(message)) return message.map(textOf).filter(Boolean).join('\n')
  if (message && typeof message === 'object') {
    if (typeof message.text === 'string') return message.text
    if (typeof message.content === 'string') return message.content
    if (message.content) return textOf(message.content)
    if (message.message?.content) return textOf(message.message.content)
  }
  return ''
}