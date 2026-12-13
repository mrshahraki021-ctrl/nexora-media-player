export type LibraryItem = {
  id: string
  url: string
  title: string
  kind: string
  updatedAt: number
  position: number
  duration: number
  restorable: boolean
}

type LibraryState = { history: LibraryItem[]; favorites: LibraryItem[] }

const STORAGE_KEY = 'nexora.media-library.v1'
const EMPTY: LibraryState = { history: [], favorites: [] }

function readState(): LibraryState {
  if (typeof window === 'undefined') return EMPTY
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<LibraryState>
    return {
      history: Array.isArray(parsed.history) ? parsed.history : [],
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
    }
  } catch {
    return EMPTY
  }
}

function writeState(state: LibraryState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage can be disabled or full; playback must continue regardless.
  }
}

function storedItem(url: string, title: string, kind: string): LibraryItem {
  const parsed = new URL(url)
  const restorable = parsed.search.length === 0
  parsed.search = ''
  parsed.hash = ''
  const safeUrl = parsed.href
  return {
    id: safeUrl,
    url: safeUrl,
    title: title || parsed.hostname,
    kind,
    updatedAt: Date.now(),
    position: 0,
    duration: 0,
    restorable,
  }
}

export function readLibrary(): LibraryState {
  return readState()
}

export function recordHistory(url: string, title: string, kind: string): LibraryState {
  const state = readState()
  const item = storedItem(url, title, kind)
  const previous = state.history.find((entry) => entry.id === item.id)
  const next = {
    ...item,
    position: previous?.position ?? 0,
    duration: previous?.duration ?? 0,
  }
  const updated = { ...state, history: [next, ...state.history.filter((entry) => entry.id !== item.id)].slice(0, 40) }
  writeState(updated)
  return updated
}

export function savePosition(url: string, position: number, duration: number): void {
  if (!Number.isFinite(position) || position < 0) return
  const state = readState()
  const safe = storedItem(url, '', 'media')
  const history = state.history.map((item) => item.id === safe.id
    ? { ...item, position, duration: Number.isFinite(duration) && duration > 0 ? duration : item.duration, updatedAt: Date.now() }
    : item)
  writeState({ ...state, history })
}

export function toggleFavorite(url: string, title: string, kind: string): LibraryState {
  const state = readState()
  const item = storedItem(url, title, kind)
  const exists = state.favorites.some((entry) => entry.id === item.id)
  const favorites = exists
    ? state.favorites.filter((entry) => entry.id !== item.id)
    : [{ ...item, updatedAt: Date.now() }, ...state.favorites].slice(0, 100)
  const updated = { ...state, favorites }
  writeState(updated)
  return updated
}

export function removeHistory(id: string): LibraryState {
  const state = readState()
  const updated = { ...state, history: state.history.filter((item) => item.id !== id) }
  writeState(updated)
  return updated
}

export function removeFavorite(id: string): LibraryState {
  const state = readState()
  const updated = { ...state, favorites: state.favorites.filter((item) => item.id !== id) }
  writeState(updated)
  return updated
}
