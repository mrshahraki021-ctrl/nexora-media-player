import { useEffect, useRef, useState } from 'react'
import {
  Activity, AudioLines, ChevronLeft, ChevronRight, CircleHelp, Clapperboard,
  Film, Link2, ListMusic, Maximize2, MonitorPlay, Pause, Play, Radio,
  Settings2, ShieldCheck, Volume2, Waves, X, Bookmark, History, Trash2,
  Captions, AudioWaveform, Gauge, ChevronDown, RefreshCw
} from 'lucide-react'
import { parsePlaylist, type PlaylistEntry } from './lib/playlists'
import { readLibrary, recordHistory, savePosition, toggleFavorite, removeHistory, removeFavorite, type LibraryItem } from './lib/library'

type SourceKind = 'video' | 'audio' | 'hls' | 'dash' | 'playlist' | 'unknown'
type PlayerStatus = 'IDLE' | 'INITIALIZING' | 'READY' | 'PLAYING' | 'PAUSED' | 'ERROR'
type VariantTrack = { id: number; audioId?: number; language?: string; label?: string | null; active?: boolean; bandwidth?: number; width?: number; height?: number; codecs?: string }
type TextTrack = { id: number; language?: string; label?: string | null; active?: boolean; kind?: string }
type PlayerController = {
  attach: (media: HTMLMediaElement) => Promise<void>
  load: (url: string) => Promise<void>
  destroy: () => Promise<void>
  addEventListener: (type: string, listener: EventListener) => void
  removeEventListener: (type: string, listener: EventListener) => void
  getVariantTracks: () => VariantTrack[]
  getTextTracks: () => TextTrack[]
  selectVariantTrack: (track: VariantTrack, clearBuffer?: boolean) => void
  selectTextTrack: (track: TextTrack) => void
  setTextTrackVisibility: (visible: boolean) => void
  addTextTrackAsync?: (uri: string, language: string, kind: string, mimeType: string, codec?: string, label?: string) => Promise<TextTrack>
}

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024

async function readResponseTextLimited(response: Response): Promise<string> {
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PLAYLIST_BYTES) {
    throw new Error('Playlist is too large. The maximum supported size is 2 MB.')
  }

  if (!response.body) {
    const text = await response.text()
    if (new TextEncoder().encode(text).byteLength > MAX_PLAYLIST_BYTES) {
      throw new Error('Playlist is too large. The maximum supported size is 2 MB.')
    }
    return text
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytesRead = 0
  let text = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytesRead += chunk.value.byteLength
      if (bytesRead > MAX_PLAYLIST_BYTES) {
        await reader.cancel()
        throw new Error('Playlist is too large. The maximum supported size is 2 MB.')
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
    return text + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

function classifySource(value: string): SourceKind {
  let pathname = ''
  try {
    pathname = new URL(value).pathname.toLowerCase()
  } catch {
    return 'unknown'
  }

  if (pathname.endsWith('.m3u8')) return 'hls'
  if (pathname.endsWith('.mpd')) return 'dash'
  if (/\.(m3u|pls|xspf)$/.test(pathname)) return 'playlist'
  if (/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/.test(pathname)) return 'audio'
  if (/\.(mp4|webm|ogv|mov|m4v|mkv)$/.test(pathname)) return 'video'
  return 'unknown'
}

function App() {
  const [url, setUrl] = useState('')
  const [activeUrl, setActiveUrl] = useState('')
  const [playbackUrl, setPlaybackUrl] = useState('')
  const [kind, setKind] = useState<SourceKind>('unknown')
  const [playbackKind, setPlaybackKind] = useState<SourceKind>('unknown')
  const [error, setError] = useState('')
  const [status, setStatus] = useState<PlayerStatus>('IDLE')
  const [muted, setMuted] = useState(false)
  const [loadVersion, setLoadVersion] = useState(0)
  const [playlistEntries, setPlaylistEntries] = useState<PlaylistEntry[]>([])
  const [selectedIndex, setSelectedIndex] = useState(-1)
  const [playlistLoading, setPlaylistLoading] = useState(false)
  const [library, setLibrary] = useState(() => readLibrary())
  const [libraryTab, setLibraryTab] = useState<'recent' | 'favorites'>('recent')
  const [resumePosition, setResumePosition] = useState<number | null>(null)
  const [variantTracks, setVariantTracks] = useState<VariantTrack[]>([])
  const [textTracks, setTextTracks] = useState<TextTrack[]>([])
  const [nativeTextTracks, setNativeTextTracks] = useState<Array<{ index: number; label: string; language: string }>>([])
  const [selectedTextTrack, setSelectedTextTrack] = useState('off')
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const [diagnosticsVersion, setDiagnosticsVersion] = useState(0)
  const [playbackRate, setPlaybackRate] = useState('1')
  const [subtitleUrl, setSubtitleUrl] = useState('')
  const playerRef = useRef<PlayerController | null>(null)
  const mediaRef = useRef<HTMLMediaElement | null>(null)

  useEffect(() => {
    if (!activeUrl || kind !== 'playlist') return

    const controller = new AbortController()
    const loadPlaylist = async () => {
      setPlaylistLoading(true)
      setError('')
      setStatus('INITIALIZING')
      try {
        const response = await fetch(activeUrl, {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          signal: controller.signal,
          headers: { Accept: 'audio/x-mpegurl, audio/mpegurl, application/vnd.apple.mpegurl, application/xspf+xml, audio/x-scpls, text/plain, application/xml, */*' },
        })
        if (!response.ok) throw new Error(`The server returned HTTP ${response.status}.`)
        const text = await readResponseTextLimited(response)
        const entries = parsePlaylist(text, activeUrl)
        if (!entries.length) throw new Error('No playable HTTP or HTTPS media entries were found in this playlist.')
        if (controller.signal.aborted) return
        setPlaylistEntries(entries)
        setSelectedIndex(0)
        const first = entries[0]
        const detected = classifySource(first.url)
        const nextKind = detected === 'audio' || detected === 'hls' || detected === 'dash' ? detected : 'video'
        setPlaybackKind(nextKind)
        setPlaybackUrl(first.url)
        setStatus('INITIALIZING')
      } catch (reason) {
        if (controller.signal.aborted) return
        const message = reason instanceof Error ? reason.message : 'Unknown playlist error'
        setStatus('ERROR')
        setError(`Playlist could not be loaded: ${message} Check that the playlist URL is public and allows browser CORS access.`)
      } finally {
        if (!controller.signal.aborted) setPlaylistLoading(false)
      }
    }

    void loadPlaylist()
    return () => controller.abort()
  }, [activeUrl, kind])

  useEffect(() => {
    const media = mediaRef.current
    if (!playbackUrl || !media || playbackKind === 'playlist') return

    let cancelled = false
    setError('')
    setStatus('INITIALIZING')

    setVariantTracks([])
    setTextTracks([])
    setNativeTextTracks([])
    setSelectedTextTrack('off')

    if (playbackKind === 'hls' || playbackKind === 'dash') {
      const video = media as HTMLVideoElement
      const initialize = async () => {
        let player: PlayerController | null = null
        try {
          const shakaModule = await import('shaka-player')
          if (cancelled) return
          shakaModule.default.polyfill.installAll()
          if (!shakaModule.default.Player.isBrowserSupported()) {
            setStatus('ERROR')
            setError('این مرورگر از قابلیت‌های لازم برای پخش تطبیقی پشتیبانی نمی‌کند.')
            return
          }
          player = new shakaModule.default.Player() as unknown as PlayerController
          playerRef.current = player
          const onPlayerError = (event: Event) => {
            const detail = (event as Event & { detail?: { code?: number } }).detail
            if (cancelled) return
            setStatus('ERROR')
            setError(detail?.code
              ? `پخش استریم با خطای موتور Shaka مواجه شد (کد ${detail.code}). دسترسی CORS و آدرس Manifest را بررسی کنید.`
              : 'پخش استریم ناموفق بود. آدرس و دسترسی منبع را بررسی کنید.')
          }
          player.addEventListener('error', onPlayerError)
          await player.attach(video)
          await player.load(playbackUrl)
          if (cancelled) return
          setVariantTracks(player.getVariantTracks())
          setTextTracks(player.getTextTracks())
          setStatus('READY')
        } catch (reason) {
          if (cancelled) return
          setStatus('ERROR')
          const message = reason instanceof Error ? reason.message : 'Unknown playback error'
          setError(`بارگذاری استریم انجام نشد: ${message}`)
        }
      }

      void initialize()
      return () => {
        cancelled = true
        const player = playerRef.current
        playerRef.current = null
        if (player) void player.destroy()
      }
    }

    media.src = playbackUrl
    media.load()
    const syncNativeTracks = () => {
      const tracks = Array.from(media.textTracks).map((track, index) => ({
        index,
        label: track.label || track.language || `Subtitle ${index + 1}`,
        language: track.language || '',
      }))
      setNativeTextTracks(tracks)
      setDiagnosticsVersion((value) => value + 1)
    }
    media.addEventListener('loadedmetadata', syncNativeTracks)
    media.addEventListener('addtrack', syncNativeTracks)
    setStatus('READY')
    return () => {
      cancelled = true
      media.pause()
      media.removeEventListener('loadedmetadata', syncNativeTracks)
      media.removeEventListener('addtrack', syncNativeTracks)
      media.removeAttribute('src')
      media.load()
    }
  }, [playbackUrl, playbackKind, loadVersion])

  useEffect(() => {
    if (!playbackUrl || playbackKind === 'playlist') return
    const title = currentEntry?.title || (() => {
      try { return decodeURIComponent(new URL(playbackUrl).pathname.split('/').filter(Boolean).pop() || '') || 'Media source' }
      catch { return 'Media source' }
    })()
    setLibrary(recordHistory(playbackUrl, title, playbackKind))
  }, [playbackUrl, playbackKind])

  useEffect(() => {
    const media = mediaRef.current
    if (!media || !playbackUrl) return
    const persist = () => {
      if (media.currentTime > 0) savePosition(playbackUrl, media.currentTime, media.duration)
    }
    media.addEventListener('timeupdate', persist)
    return () => {
      persist()
      media.removeEventListener('timeupdate', persist)
    }
  }, [playbackUrl])

  const playEntry = (index: number) => {
    const entry = playlistEntries[index]
    if (!entry) return
    const detected = classifySource(entry.url)
    if (detected === 'playlist') {
      setError('Nested playlists are not supported yet. Open the nested playlist URL separately.')
      return
    }
    const nextKind = detected === 'audio' || detected === 'hls' || detected === 'dash' ? detected : 'video'
    setSelectedIndex(index)
    setPlaybackKind(nextKind)
    setPlaybackUrl(entry.url)
    setError('')
    setStatus('INITIALIZING')
  }

  const playNext = () => {
    if (selectedIndex >= 0 && selectedIndex < playlistEntries.length - 1) {
      playEntry(selectedIndex + 1)
    } else if (kind === 'playlist') {
      setStatus('PAUSED')
    }
  }

  const playPrevious = () => {
    if (selectedIndex > 0) playEntry(selectedIndex - 1)
    else if (mediaRef.current) mediaRef.current.currentTime = 0
  }

  const loadSource = () => {
    const value = url.trim()
    if (!value) {
      setError('لطفاً ابتدا یک لینک رسانه وارد کنید.')
      return
    }

    try {
      const parsed = new URL(value)
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('protocol')
    } catch {
      setError('لینک معتبر نیست. آدرس باید با http:// یا https:// شروع شود.')
      return
    }

    const detected = classifySource(value)
    setError('')
    setStatus('INITIALIZING')
    setKind(detected)
    setActiveUrl(value)
    setPlaylistEntries([])
    setSelectedIndex(-1)
    if (detected !== 'playlist') {
      const nextKind = detected === 'unknown' ? 'video' : detected
      setPlaybackKind(nextKind)
      setPlaybackUrl(value)
    } else {
      setPlaybackKind('unknown')
      setPlaybackUrl('')
    }
    setLoadVersion((version) => version + 1)
  }

  const togglePlayback = async () => {
    const media = mediaRef.current
    if (!media) return
    if (media.paused) {
      try {
        await media.play()
      } catch {
        setStatus('ERROR')
        setError('پخش شروع نشد. سازگاری فرمت، مجوز پخش و دسترسی منبع را بررسی کنید.')
      }
    } else {
      media.pause()
    }
  }

  const toggleMute = () => {
    const nextMuted = !muted
    setMuted(nextMuted)
    if (mediaRef.current) mediaRef.current.muted = nextMuted
  }

  const toggleFullscreen = async () => {
    const media = mediaRef.current
    if (!media) return
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await media.requestFullscreen()
    } catch {
      setError('مرورگر اجازه ورود به حالت تمام‌صفحه را نداد.')
    }
  }

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName) || target.isContentEditable)) return
      if (!playbackUrl) return
      if (event.code === 'Space') {
        event.preventDefault()
        void togglePlayback()
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (!mediaRef.current || !Number.isFinite(mediaRef.current.duration)) return
        event.preventDefault()
        mediaRef.current.currentTime = Math.max(0, Math.min(mediaRef.current.duration, mediaRef.current.currentTime + (event.key === 'ArrowRight' ? 10 : -10)))
      } else if (event.key.toLowerCase() === 'm') {
        toggleMute()
      } else if (event.key.toLowerCase() === 'f') {
        void toggleFullscreen()
      } else if (event.key.toLowerCase() === 'p' && playbackKind !== 'audio') {
        void togglePictureInPicture()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [playbackUrl, muted, status])

  const currentIsFavorite = Boolean(playbackUrl && library.favorites.some((item) => item.url === (() => {
    try { const parsed = new URL(playbackUrl); parsed.search = ''; parsed.hash = ''; return parsed.href } catch { return playbackUrl }
  })()))

  const handleToggleFavorite = () => {
    if (!playbackUrl) return
    const title = currentEntry?.title || 'Media source'
    setLibrary(toggleFavorite(playbackUrl, title, playbackKind))
  }

  const openLibraryItem = (item: LibraryItem) => {
    if (!item.restorable) {
      setError('این لینک دارای پارامترهای موقت یا حساس بوده و برای حفظ حریم خصوصی ذخیره نشده است. لینک تازه را دوباره وارد کنید.')
      return
    }
    setUrl(item.url)
    setError('')
    const detected = classifySource(item.url)
    setKind(detected)
    setActiveUrl(item.url)
    setPlaylistEntries([])
    setSelectedIndex(-1)
    setPlaybackKind(detected === 'unknown' ? 'video' : detected)
    setPlaybackUrl(item.url)
    setLoadVersion((version) => version + 1)
    setResumePosition(item.position > 5 ? item.position : null)
  }

  const selectAudioTrack = (trackId: number) => {
    const player = playerRef.current
    const track = player?.getVariantTracks().find((item) => item.id === trackId)
    if (!player || !track) return
    player.selectVariantTrack(track, true)
    setVariantTracks(player.getVariantTracks())
  }

  const selectSubtitleTrack = (value: string) => {
    setSelectedTextTrack(value)
    if (playerRef.current) {
      if (value === 'off') {
        playerRef.current.setTextTrackVisibility(false)
      } else {
        const track = playerRef.current.getTextTracks().find((item) => item.id === Number(value))
        if (track) {
          playerRef.current.selectTextTrack(track)
          playerRef.current.setTextTrackVisibility(true)
        }
      }
      setTextTracks(playerRef.current.getTextTracks())
      return
    }
    const media = mediaRef.current
    if (!media) return
    Array.from(media.textTracks).forEach((track, index) => {
      track.mode = value === String(index) ? 'showing' : 'disabled'
    })
  }

  const refreshDiagnostics = () => setDiagnosticsVersion((value) => value + 1)

  const applyResumePosition = (event: React.SyntheticEvent<HTMLMediaElement>) => {
    if (resumePosition === null) return
    const media = event.currentTarget
    const upperBound = Number.isFinite(media.duration) && media.duration > 2 ? media.duration - 2 : resumePosition
    media.currentTime = Math.min(resumePosition, upperBound)
    setResumePosition(null)
  }

  const changePlaybackRate = (value: string) => {
    setPlaybackRate(value)
    if (mediaRef.current) mediaRef.current.playbackRate = Number(value)
  }

  const togglePictureInPicture = async () => {
    const video = mediaRef.current as HTMLVideoElement | null
    if (!video || !('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled || !('requestPictureInPicture' in video)) {
      setError('Picture-in-Picture در این مرورگر یا برای این منبع در دسترس نیست.')
      return
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await video.requestPictureInPicture()
    } catch {
      setError('ورود به حالت Picture-in-Picture ناموفق بود.')
    }
  }

  const addExternalSubtitle = async () => {
    const value = subtitleUrl.trim()
    if (!value) return
    let parsed: URL
    try {
      parsed = new URL(value)
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.pathname.toLowerCase().endsWith('.vtt')) throw new Error('invalid')
    } catch {
      setError('زیرنویس خارجی باید یک لینک معتبر HTTP/HTTPS با فرمت WebVTT (.vtt) باشد.')
      return
    }

    try {
      if (isManifest && playerRef.current?.addTextTrackAsync) {
        const track = await playerRef.current.addTextTrackAsync(parsed.href, 'en', 'subtitle', 'text/vtt', undefined, 'External subtitle')
        const player = playerRef.current
        if (player) {
          player.selectTextTrack(track)
          player.setTextTrackVisibility(true)
          setTextTracks(player.getTextTracks())
          setSelectedTextTrack(String(track.id))
        }
      } else {
        const media = mediaRef.current
        if (!media || isManifest) throw new Error('subtitle engine unavailable')
        const element = document.createElement('track')
        element.kind = 'subtitles'
        element.label = 'External subtitle'
        element.srclang = 'en'
        element.src = parsed.href
        element.default = true
        media.appendChild(element)
        const index = media.textTracks.length - 1
        if (media.textTracks[index]) media.textTracks[index].mode = 'showing'
        setNativeTextTracks((tracks) => [...tracks, { index, label: 'External subtitle', language: 'en' }])
        setSelectedTextTrack(String(index))
      }
      setSubtitleUrl('')
      setError('')
    } catch {
      setError('افزودن زیرنویس انجام نشد. دسترسی CORS و معتبر بودن فایل WebVTT را بررسی کنید.')
    }
  }

  useEffect(() => {
    if (mediaRef.current) mediaRef.current.playbackRate = Number(playbackRate)
  }, [playbackUrl, playbackRate])

  const isAudio = playbackKind === 'audio'
  const isPlaylist = kind === 'playlist'
  const isManifest = playbackKind === 'hls' || playbackKind === 'dash'
  const mediaLabel = playbackKind === 'hls' ? 'HLS STREAM' : playbackKind === 'dash' ? 'MPEG-DASH' : playbackKind.toUpperCase()
  const currentEntry = selectedIndex >= 0 ? playlistEntries[selectedIndex] : undefined

  return (
    <main className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="topbar">
        <a className="brand" href="#" aria-label="NEXORA home">
          <span className="brand-mark"><Waves size={21} strokeWidth={2.4} /></span>
          <span>NEXORA<span className="brand-dot">.</span></span>
        </a>
        <div className="topbar-center"><span className="status-dot" /> UNIVERSAL MEDIA ENVIRONMENT</div>
        <button className="icon-button" aria-label="Settings"><Settings2 size={19} /></button>
      </header>

      <section className="hero">
        <div className="eyebrow"><span className="eyebrow-line" /> YOUR MEDIA. YOUR WAY.</div>
        <h1>One Player.<br /><span>Every Stream.</span></h1>
        <p className="hero-copy">A unified space for the media you love.<br className="desktop-break" /> Drop a link, press play, and take control.</p>
      </section>

      <section className="workspace">
        <div className="input-panel">
          <div className="panel-heading">
            <div className="panel-icon"><Link2 size={18} /></div>
            <div><h2>Source input</h2><p>Paste a direct media, stream, or playlist URL</p></div>
            <span className="secure-label"><ShieldCheck size={13} /> PRIVATE</span>
          </div>
          <div className="url-entry">
            <Link2 size={18} className="url-icon" />
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && loadSource()}
              placeholder="https://example.com/media/stream.m3u8"
              aria-label="Media URL"
              spellCheck={false}
            />
            {url && <button className="clear-button" onClick={() => setUrl('')} aria-label="Clear URL"><X size={16} /></button>}
            <button className="load-button" onClick={loadSource}><Play size={15} fill="currentColor" /> Load source</button>
          </div>
          {error && <p className="error-message">{error}</p>}
          <div className="format-row">
            <span>SUPPORTED INPUT TYPES</span>
            <div className="format-tags"><span>DIRECT URL</span><span>HLS / M3U8</span><span>MPEG-DASH</span><span>M3U / PLS / XSPF</span><span>LIVE</span></div>
          </div>
        </div>

        <div className="player-panel">
          <div className="player-topline">
            <div className="player-title"><span className="live-indicator" /> PLAYER WINDOW</div>
            <span className="player-resolution">{status}</span>
          </div>
          <div className={`player-screen ${isAudio ? 'audio-screen' : ''}`}>
            {activeUrl ? (
              isPlaylist && !playbackUrl ? (
                <div className="empty-state">
                  <ListMusic size={42} />
                  <h3>{playlistLoading ? 'Reading playlist…' : 'Playlist source detected'}</h3>
                  <p>{playlistLoading ? 'Fetching entries and preparing the queue.' : 'The playlist is ready when its entries have been loaded.'}</p>
                </div>
              ) : (
                <>
                  {isAudio ? (
                    <div className="audio-visual">
                      <div className="audio-orb"><AudioLines size={42} /></div>
                      <div className="audio-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
                      <span>{currentEntry?.title || 'AUDIO SOURCE'}</span>
                      <audio
                        ref={(element) => { mediaRef.current = element }}
                        className="audio-native"
                        controls
                        onLoadedMetadata={applyResumePosition}
                        onPlay={() => setStatus('PLAYING')}
                        onPause={() => setStatus('PAUSED')}
                        onEnded={isPlaylist ? playNext : undefined}
                        onError={() => { setStatus('ERROR'); setError('مرورگر نتوانست فایل صوتی را پخش کند. فرمت و دسترسی منبع را بررسی کنید.') }}
                      />
                    </div>
                  ) : (
                    <video
                      ref={(element) => { mediaRef.current = element }}
                      className="media-element"
                      controls
                      playsInline
                      onLoadedMetadata={applyResumePosition}
                      onPlay={() => setStatus('PLAYING')}
                      onPause={() => setStatus('PAUSED')}
                      onEnded={isPlaylist ? playNext : undefined}
                      onError={() => {
                        if (!isManifest) {
                          setStatus('ERROR')
                          setError('پخش مستقیم ناموفق بود. ممکن است فرمت، کدک یا دسترسی CORS با مرورگر سازگار نباشد.')
                        }
                      }}
                    />
                  )}
                  <div className="source-chip"><span /> {isManifest ? 'SHAKA ENGINE' : 'NATIVE PLAYER'}</div>
                </>
              )
            ) : (
              <div className="empty-state">
                <div className="play-emblem"><MonitorPlay size={35} strokeWidth={1.35} /></div>
                <h3>Your screen. Your streams.</h3>
                <p>Enter a media URL above to initialize the player.</p>
                <div className="empty-hints"><span><Film size={14} /> VIDEO</span><span><AudioLines size={14} /> AUDIO</span><span><Radio size={14} /> LIVE</span></div>
              </div>
            )}
          </div>
          <div className="player-controls">
            <div className="control-left">
              <button className="play-control" onClick={togglePlayback} disabled={!playbackUrl}>
                <span>{status === 'PLAYING' ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</span>
              </button>
              <div><strong>{currentEntry?.title || (activeUrl ? (isAudio ? 'Audio source' : 'Media source') : 'Nothing playing')}</strong><small>{activeUrl ? mediaLabel : 'Awaiting source'}</small></div>
            </div>
            <div className="control-right">
              {isPlaylist && <><button className="icon-button" aria-label="Previous track" onClick={playPrevious} disabled={selectedIndex < 0}><ChevronLeft size={18} /></button><button className="icon-button" aria-label="Next track" onClick={playNext} disabled={selectedIndex < 0 || selectedIndex >= playlistEntries.length - 1}><ChevronRight size={18} /></button></>}
              <button className={`icon-button favorite-button ${currentIsFavorite ? 'is-favorite' : ''}`} aria-label={currentIsFavorite ? 'Remove from favorites' : 'Add to favorites'} onClick={handleToggleFavorite} disabled={!playbackUrl}><Bookmark size={17} fill={currentIsFavorite ? 'currentColor' : 'none'} /></button>
              <span className="control-quality"><Activity size={14} /> {status}</span>
              <button className="icon-button" aria-label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}><Volume2 size={18} /></button>
              <button className="icon-button" aria-label="Fullscreen" onClick={toggleFullscreen}><Maximize2 size={17} /></button>
            </div>
          </div>
        </div>

        {isPlaylist && (
          <section className="playlist-panel">
            <div className="playlist-heading">
              <div><div className="playlist-title"><ListMusic size={17} /> PLAYBACK QUEUE</div><p>{playlistEntries.length} {playlistEntries.length === 1 ? 'item' : 'items'} · {currentEntry ? `Now playing: ${currentEntry.title}` : 'Waiting for playlist'}</p></div>
              <span className="playlist-count">{playlistEntries.length.toString().padStart(2, '0')} TRACKS</span>
            </div>
            {playlistEntries.length > 0 ? (
              <div className="playlist-list">
                {playlistEntries.map((entry, index) => (
                  <button key={`${entry.url}-${index}`} className={`playlist-item ${selectedIndex === index ? 'active' : ''}`} onClick={() => playEntry(index)}>
                    <span className="track-index">{selectedIndex === index ? <Waves size={15} /> : (index + 1).toString().padStart(2, '0')}</span>
                    <span className="track-copy"><strong>{entry.title}</strong><small>{entry.creator ? `${entry.creator} · ` : ''}{new URL(entry.url).hostname}</small></span>
                    <span className="track-duration">{entry.duration !== undefined ? (entry.duration >= 3600 ? new Date(entry.duration * 1000).toISOString().slice(11, 19) : new Date(entry.duration * 1000).toISOString().slice(14, 19)) : '—'}</span>
                    <Play size={14} className="track-play" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="playlist-empty">{playlistLoading ? 'Loading playlist entries…' : 'No playlist entries to display.'}</div>
            )}
          </section>
        )}

        {playbackUrl && (
          <section className="advanced-panel">
            <div className="advanced-heading">
              <div><div className="playlist-title"><Settings2 size={17} /> PLAYBACK TOOLS</div><p>Audio, subtitle and stream diagnostics controls</p></div>
              <button className="diagnostics-toggle" onClick={() => { setDiagnosticsOpen((value) => !value); refreshDiagnostics() }}>
                <Gauge size={14} /> {diagnosticsOpen ? 'Hide diagnostics' : 'Diagnostics'} <ChevronDown size={14} className={diagnosticsOpen ? 'rotated' : ''} />
              </button>
            </div>
            <div className="track-controls">
              <label className="track-select">
                <span><Gauge size={14} /> PLAYBACK SPEED</span>
                <select value={playbackRate} onChange={(event) => changePlaybackRate(event.target.value)}>
                  {['0.5', '0.75', '1', '1.25', '1.5', '1.75', '2'].map((rate) => <option key={rate} value={rate}>{rate === '1' ? 'Normal (1×)' : `${rate}×`}</option>)}
                </select>
              </label>
              <div className="track-select">
                <span><MonitorPlay size={14} /> PICTURE-IN-PICTURE</span>
                <button className="pip-button" onClick={() => void togglePictureInPicture()} disabled={isAudio || !playbackUrl}>Open floating video</button>
              </div>
              <label className="track-select">
                <span><AudioWaveform size={14} /> AUDIO / QUALITY</span>
                <select value={String(variantTracks.find((track) => track.active)?.id ?? '')} onChange={(event) => selectAudioTrack(Number(event.target.value))} disabled={!variantTracks.length}>
                  {!variantTracks.length && <option value="">Native / unavailable</option>}
                  {variantTracks.map((track) => <option key={track.id} value={track.id}>{[track.label, track.language, track.height ? `${track.height}p` : '', track.bandwidth ? `${Math.round(track.bandwidth / 1000)} kbps` : ''].filter(Boolean).join(' · ') || `Variant ${track.id}`}</option>)}
                </select>
              </label>
              <label className="track-select">
                <span><Captions size={14} /> SUBTITLES</span>
                <select value={selectedTextTrack} onChange={(event) => selectSubtitleTrack(event.target.value)} disabled={!textTracks.length && !nativeTextTracks.length}>
                  <option value="off">Off</option>
                  {textTracks.map((track) => <option key={track.id} value={String(track.id)}>{[track.label, track.language, track.kind].filter(Boolean).join(' · ') || `Subtitle ${track.id}`}</option>)}
                  {nativeTextTracks.map((track) => <option key={track.index} value={String(track.index)}>{[track.label, track.language].filter(Boolean).join(' · ')}</option>)}
                </select>
              </label>
            </div>
            <div className="external-subtitle">
              <label htmlFor="subtitle-url"><Captions size={14} /> ADD EXTERNAL WEBVTT SUBTITLE</label>
              <div><input id="subtitle-url" value={subtitleUrl} onChange={(event) => setSubtitleUrl(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void addExternalSubtitle()} placeholder="https://example.com/subtitles.vtt" /><button onClick={() => void addExternalSubtitle()} disabled={!subtitleUrl.trim()}>Add subtitle</button></div>
              <small>WebVTT (.vtt) only. Remote subtitle hosts must allow browser CORS access.</small>
            </div>
            {diagnosticsOpen && (
              <div className="diagnostics-grid">
                <div><small>ENGINE</small><strong>{isManifest ? 'Shaka Player' : 'Browser Native'}</strong></div>
                <div><small>STREAM TYPE</small><strong>{mediaLabel}</strong></div>
                <div><small>PLAYER STATE</small><strong>{status}</strong></div>
                <div><small>RESOLUTION</small><strong>{(mediaRef.current as HTMLVideoElement | null)?.videoWidth ? `${(mediaRef.current as HTMLVideoElement).videoWidth} × ${(mediaRef.current as HTMLVideoElement).videoHeight}` : 'Not reported'}</strong></div>
                <div><small>DURATION</small><strong>{mediaRef.current && Number.isFinite(mediaRef.current.duration) ? new Date(mediaRef.current.duration * 1000).toISOString().slice(11, 19) : 'Live / unknown'}</strong></div>
                <div><small>BUFFERED</small><strong>{mediaRef.current?.buffered.length ? `${Math.round(mediaRef.current.buffered.end(mediaRef.current.buffered.length - 1) - (mediaRef.current.currentTime || 0))} sec ahead` : 'No buffer data'}</strong></div>
                <div><small>NETWORK</small><strong>{['Empty', 'Idle', 'Loading', 'No source'][mediaRef.current?.networkState ?? 0]}</strong></div>
                <div><small>READY STATE</small><strong>{['Nothing', 'Metadata', 'Current data', 'Future data', 'Enough data'][mediaRef.current?.readyState ?? 0]}</strong></div>
                <div><small>ACTIVE CODEC</small><strong>{variantTracks.find((track) => track.active)?.codecs || 'Not reported'}</strong></div>
                <div><small>STREAM BANDWIDTH</small><strong>{variantTracks.find((track) => track.active)?.bandwidth ? `${Math.round((variantTracks.find((track) => track.active)?.bandwidth || 0) / 1000)} kbps` : 'Not reported'}</strong></div>
                <div><small>SUBTITLE TRACKS</small><strong>{textTracks.length + nativeTextTracks.length}</strong></div>
                <div className="diagnostics-source"><small>MEDIA SOURCE</small><strong>{playbackUrl}</strong></div>
                <button className="diagnostics-refresh" onClick={refreshDiagnostics}><RefreshCw size={13} /> Refresh report · {diagnosticsVersion}</button>
              </div>
            )}
          </section>
        )}

        <section className="library-panel">
          <div className="library-heading">
            <div><div className="playlist-title"><History size={17} /> YOUR LIBRARY</div><p>Recent playback and saved favorites stay on this device.</p></div>
            <div className="library-tabs">
              <button className={libraryTab === 'recent' ? 'selected' : ''} onClick={() => setLibraryTab('recent')}>Recent</button>
              <button className={libraryTab === 'favorites' ? 'selected' : ''} onClick={() => setLibraryTab('favorites')}>Favorites</button>
            </div>
          </div>
          {(() => {
            const items = libraryTab === 'recent' ? library.history : library.favorites
            return items.length ? <div className="library-list">{items.map((item) => (
              <div className="library-item" key={item.id}>
                <button className="library-open" onClick={() => openLibraryItem(item)} disabled={!item.restorable}>
                  <span className="library-item-icon">{libraryTab === 'recent' ? <History size={15} /> : <Bookmark size={15} />}</span>
                  <span className="library-item-copy"><strong>{item.title}</strong><small>{item.restorable ? new URL(item.url).hostname : 'Fresh link required'} · {new Date(item.updatedAt).toLocaleDateString()}</small></span>
                  {item.position > 5 && <span className="resume-label">RESUME</span>}
                </button>
                <button className="icon-button library-remove" aria-label="Remove item" onClick={() => setLibrary(libraryTab === 'recent' ? removeHistory(item.id) : removeFavorite(item.id))}><Trash2 size={15} /></button>
              </div>
            ))}</div> : <div className="library-empty">{libraryTab === 'recent' ? 'Your playback history will appear here.' : 'Save a source with the bookmark button to find it here.'}</div>
          })()}
          <p className="library-note">Privacy: URLs with query parameters are stored without those parameters and require a fresh link to play again.</p>
        </section>

        <div className="bottom-grid">
          <div className="info-card"><div className="info-icon"><Clapperboard size={18} /></div><div><strong>One unified player</strong><p>Audio, video, and live media in one workspace.</p></div></div>
          <div className="info-card"><div className="info-icon"><Activity size={18} /></div><div><strong>Adaptive stream engine</strong><p>Shaka Player powers HLS and MPEG-DASH playback.</p></div></div>
          <div className="info-card"><div className="info-icon"><ShieldCheck size={18} /></div><div><strong>Built with care</strong><p>Direct playback where possible. No DRM bypass.</p></div></div>
        </div>
      </section>

      <footer><span>© 2026 NEXORA</span><span>ENGINEERED FOR THE FLOW <Waves size={13} /></span><span><CircleHelp size={13} /> EARLY ACCESS BUILD</span></footer>
    </main>
  )
}

export default App
