// Why a case could not be judged, in words safe to show and store: no key, address of a server or
// of a person ever leaves in them.

const maxLength = 200

const hidden: readonly [RegExp, string][] = [
  [/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[address]'],
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[address]'],
  [/\b(bearer|api[ _-]?key|apikey|authorization|token|secret)\b(\s*[:=]?\s+|\s*[:=]\s*)\S+/gi, '$1 [hidden]'],
  [/\b(sk|sb|pk|rk)[-_][\w*-]+/gi, '[hidden]'],
  [/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, '[address]'],
  [/(\b[0-9a-f]{0,4}:){3,}[0-9a-f]{0,4}\b/gi, '[address]'],
  [/\b([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?\b/gi, '[address]'],
  [/\blocalhost(:\d+)?\b/gi, '[address]'],
  // Anything long with a digit in it may be a key or an id.
  [/\b(?=[\w-]*\d)[\w-]{16,}\b/g, '[hidden]'],
]

export function errorReason(error: unknown): string {
  const status = (error as { statusCode?: unknown } | null)?.statusCode
  if (typeof status === 'number') return `The model service answered ${status}.`
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const safe = hidden.reduce((text, [pattern, word]) => text.replace(pattern, word), message).trim()
  return safe ? safe.slice(0, maxLength) : 'The case failed for an unknown reason.'
}
