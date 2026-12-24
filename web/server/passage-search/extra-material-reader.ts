import { ExtraMaterialError, type ReadExtraMaterial } from './index-extra-materials'

const bundled = '/extra-materials/'
// Where the lecturer's uploads are served from (storage/supabase-course-image-store).
const bucket = '/storage/v1/object/public/course-images/'
const timeoutMs = 30_000
// No origin of its own: a site-relative url resolved against it stays on it.
const site = 'http://site.invalid'

// Reads a file listed in a course spec. An imported spec can hold any url, so only two places are
// read: the app's own extra materials and this project's public bucket of uploads.
export function createExtraMaterialReader(options: {
  supabaseUrl: string
  // A file shipped with the app, by its name under /extra-materials/.
  readBundled: (name: string) => Promise<Uint8Array | null>
  fetch?: typeof fetch
}): ReadExtraMaterial {
  const send = options.fetch ?? fetch
  const refused = () => new ExtraMaterialError('This address can\'t be read. Upload the PDF here instead.')
  const unavailable = () => new ExtraMaterialError('The file couldn\'t be opened. Try again, or upload it again.')
  const parse = (url: string, base?: string) => {
    try {
      const parsed = new URL(url, base)
      // An encoded separator could be decoded into a way out of the folder.
      if (/%2f|%5c/i.test(parsed.pathname)) throw refused()
      return parsed
    }
    catch {
      throw refused()
    }
  }

  return async (url) => {
    if (url.startsWith('/')) {
      const parsed = parse(url, site)
      if (parsed.origin !== site || !parsed.pathname.startsWith(bundled)) throw refused()
      const name = decodeURIComponent(parsed.pathname.slice(bundled.length))
      if (!name || /[/\\:]/.test(name)) throw refused()
      const file = await options.readBundled(name)
      if (!file) throw unavailable()
      return file
    }
    const parsed = parse(url)
    if (parsed.origin !== new URL(options.supabaseUrl).origin || !parsed.pathname.startsWith(bucket)) throw refused()
    const response = await send(parsed, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) throw unavailable()
    return new Uint8Array(await response.arrayBuffer())
  }
}
