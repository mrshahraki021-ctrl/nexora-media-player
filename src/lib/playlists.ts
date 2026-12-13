export type PlaylistFormat = 'm3u' | 'pls' | 'xspf'

export type PlaylistEntry = {
  title: string
  url: string
  duration?: number
  creator?: string
}

const MAX_ENTRIES = 500
const MAX_TEXT_LENGTH = 2 * 1024 * 1024

function resolveMediaUrl(value: string, baseUrl: string): string | null {
  const candidate = value.trim()
  if (!candidate) return null

  try {
    const resolved = new URL(candidate, baseUrl)
    if (!['http:', 'https:'].includes(resolved.protocol)) return null
    if (resolved.username || resolved.password) return null
    return resolved.href
  } catch {
    return null
  }
}

function fallbackTitle(url: string, index: number): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '')
    return name || `Track ${index + 1}`
  } catch {
    return `Track ${index + 1}`
  }
}

function limitEntries(entries: PlaylistEntry[]): PlaylistEntry[] {
  return entries.slice(0, MAX_ENTRIES)
}

export function detectPlaylistFormat(playlistUrl: string, content: string): PlaylistFormat {
  const pathname = new URL(playlistUrl).pathname.toLowerCase()
  if (pathname.endsWith('.pls')) return 'pls'
  if (pathname.endsWith('.xspf')) return 'xspf'
  if (pathname.endsWith('.m3u')) return 'm3u'

  const trimmed = content.trimStart()
  if (/^\[playlist\]/i.test(trimmed)) return 'pls'
  if (/<\?xml|<playlist[\s>]/i.test(trimmed)) return 'xspf'
  return 'm3u'
}

export function parseM3U(content: string, baseUrl: string): PlaylistEntry[] {
  const entries: PlaylistEntry[] = []
  let pendingTitle = ''
  let pendingDuration: number | undefined

  for (const rawLine of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue

    if (line.startsWith('#EXTINF:')) {
      const metadata = line.slice(8)
      const comma = metadata.indexOf(',')
      const durationText = comma >= 0 ? metadata.slice(0, comma).trim() : metadata.trim()
      const titleText = comma >= 0 ? metadata.slice(comma + 1).trim() : ''
      const duration = Number(durationText)
      pendingDuration = Number.isFinite(duration) && duration >= 0 ? duration : undefined
      pendingTitle = titleText
      continue
    }

    if (line.startsWith('#')) continue

    const url = resolveMediaUrl(line, baseUrl)
    if (!url) {
      pendingTitle = ''
      pendingDuration = undefined
      continue
    }

    const index = entries.length
    entries.push({
      title: pendingTitle || fallbackTitle(url, index),
      url,
      ...(pendingDuration !== undefined ? { duration: pendingDuration } : {}),
    })
    pendingTitle = ''
    pendingDuration = undefined
    if (entries.length >= MAX_ENTRIES) break
  }

  return limitEntries(entries)
}

export function parsePLS(content: string, baseUrl: string): PlaylistEntry[] {
  const fields = new Map<number, { url?: string; title?: string; length?: number }>()
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/)

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith(';') || /^\[playlist\]$/i.test(line)) continue

    const match = /^(File|Title|Length)(\d+)\s*=\s*(.*)$/i.exec(line)
    if (!match) continue

    const key = match[1].toLowerCase()
    const index = Number(match[2])
    if (!Number.isSafeInteger(index) || index < 1) continue
    const record = fields.get(index) ?? {}

    if (key === 'file') record.url = match[3].trim()
    if (key === 'title') record.title = match[3].trim()
    if (key === 'length') {
      const length = Number(match[3].trim())
      if (Number.isFinite(length) && length >= 0) record.length = length
    }
    fields.set(index, record)
  }

  const entries: PlaylistEntry[] = []
  for (const [index, record] of [...fields.entries()].sort((a, b) => a[0] - b[0])) {
    if (!record.url) continue
    const url = resolveMediaUrl(record.url, baseUrl)
    if (!url) continue
    entries.push({
      title: record.title || fallbackTitle(url, entries.length),
      url,
      ...(record.length !== undefined && record.length >= 0 ? { duration: record.length } : {}),
    })
    if (entries.length >= MAX_ENTRIES) break
  }

  return entries
}

export function parseXSPF(content: string, baseUrl: string): PlaylistEntry[] {
  const document = new DOMParser().parseFromString(content, 'application/xml')
  if (document.querySelector('parsererror')) {
    throw new Error('The XSPF document is not valid XML.')
  }

  const tracks = Array.from(document.getElementsByTagNameNS('*', 'track'))
  const entries: PlaylistEntry[] = []

  for (const track of tracks) {
    const location = track.getElementsByTagNameNS('*', 'location')[0]?.textContent?.trim()
    if (!location) continue
    const url = resolveMediaUrl(location, baseUrl)
    if (!url) continue

    const title = track.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim()
    const creator = track.getElementsByTagNameNS('*', 'creator')[0]?.textContent?.trim()
    const durationText = track.getElementsByTagNameNS('*', 'duration')[0]?.textContent?.trim()
    const durationMs = durationText ? Number(durationText) : NaN

    entries.push({
      title: title || fallbackTitle(url, entries.length),
      url,
      ...(creator ? { creator } : {}),
      ...(Number.isFinite(durationMs) && durationMs >= 0 ? { duration: durationMs / 1000 } : {}),
    })
    if (entries.length >= MAX_ENTRIES) break
  }

  return entries
}

export function parsePlaylist(content: string, playlistUrl: string): PlaylistEntry[] {
  if (content.length > MAX_TEXT_LENGTH) {
    throw new Error('Playlist is too large. The maximum supported size is 2 MB.')
  }

  const format = detectPlaylistFormat(playlistUrl, content)
  if (format === 'pls') return parsePLS(content, playlistUrl)
  if (format === 'xspf') return parseXSPF(content, playlistUrl)
  return parseM3U(content, playlistUrl)
}
