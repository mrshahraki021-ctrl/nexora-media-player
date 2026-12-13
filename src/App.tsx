import { useEffect, useRef, useState } from 'react'
import shaka from 'shaka-player'
import {
  Activity, AudioLines, CircleHelp, Clapperboard, Film, Link2,
  ListMusic, Maximize2, MonitorPlay, Pause, Play, Radio,
  Settings2, ShieldCheck, Volume2, Waves, X
} from 'lucide-react'

type SourceKind = 'video' | 'audio' | 'hls' | 'dash' | 'playlist' | 'unknown'
type PlayerStatus = 'IDLE' | 'INITIALIZING' | 'READY' | 'PLAYING' | 'PAUSED' | 'ERROR'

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
  const [kind, setKind] = useState<SourceKind>('unknown')
  const [error, setError] = useState('')
  const [status, setStatus] = useState<PlayerStatus>('IDLE')
  const [muted, setMuted] = useState(false)
  const [loadVersion, setLoadVersion] = useState(0)
  const mediaRef = useRef<HTMLMediaElement | null>(null)

  useEffect(() => {
    const media = mediaRef.current
    if (!activeUrl || !media) return

    let cancelled = false
    setError('')
    setStatus('INITIALIZING')

    if (kind === 'hls' || kind === 'dash') {
      const video = media as HTMLVideoElement
      shaka.polyfill.installAll()
      if (!shaka.Player.isBrowserSupported()) {
        setStatus('ERROR')
        setError('این مرورگر از قابلیت‌های لازم برای پخش تطبیقی پشتیبانی نمی‌کند.')
        return
      }
      const player = new shaka.Player()

      const onPlayerError = (event: Event) => {
        const detail = (event as Event & { detail?: { code?: number; message?: string } }).detail
        if (cancelled) return
        setStatus('ERROR')
        setError(
          detail?.code
            ? `پخش استریم با خطای موتور Shaka مواجه شد (کد ${detail.code}). دسترسی CORS و آدرس Manifest را بررسی کنید.`
            : 'پخش استریم ناموفق بود. آدرس و دسترسی منبع را بررسی کنید.',
        )
      }

      player.addEventListener('error', onPlayerError)

      const initialize = async () => {
        try {
          await player.attach(video)
          await player.load(activeUrl)
          if (!cancelled) setStatus('READY')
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
        player.removeEventListener('error', onPlayerError)
        void player.destroy()
      }
    }

    media.src = activeUrl
    media.load()
    setStatus('READY')

    return () => {
      cancelled = true
      media.pause()
      media.removeAttribute('src')
      media.load()
    }
  }, [activeUrl, kind, loadVersion])

  const loadSource = () => {
    const value = url.trim()
    if (!value) {
      setError('لطفاً ابتدا یک لینک رسانه وارد کنید.')
      return
    }

    try {
      const parsed = new URL(value)
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol')
    } catch {
      setError('لینک معتبر نیست. آدرس باید با http:// یا https:// شروع شود.')
      return
    }

    setError('')
    setStatus('INITIALIZING')
    setKind(classifySource(value))
    setActiveUrl(value)
    setLoadVersion((version) => version + 1)
  }

  const togglePlayback = async () => {
    const media = mediaRef.current
    if (!media || kind === 'playlist') return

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

  const isAudio = kind === 'audio'
  const isPlaylist = kind === 'playlist'
  const isManifest = kind === 'hls' || kind === 'dash'
  const mediaLabel = kind === 'hls' ? 'HLS STREAM' : kind === 'dash' ? 'MPEG-DASH' : kind.toUpperCase()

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
            <div><h2>Source input</h2><p>Paste a direct media or stream URL</p></div>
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
            <div className="format-tags"><span>DIRECT URL</span><span>HLS / M3U8</span><span>MPEG-DASH</span><span>PLAYLISTS</span><span>LIVE</span></div>
          </div>
        </div>

        <div className="player-panel">
          <div className="player-topline">
            <div className="player-title"><span className="live-indicator" /> PLAYER WINDOW</div>
            <span className="player-resolution">{status}</span>
          </div>
          <div className={`player-screen ${isAudio ? 'audio-screen' : ''}`}>
            {activeUrl ? (
              isPlaylist ? (
                <div className="empty-state">
                  <ListMusic size={42} />
                  <h3>Playlist source detected</h3>
                  <p>M3U, PLS and XSPF parsing will be added in the playlist module.</p>
                </div>
              ) : (
                <>
                  {isAudio ? (
                    <div className="audio-visual">
                      <div className="audio-orb"><AudioLines size={42} /></div>
                      <div className="audio-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
                      <span>AUDIO SOURCE</span>
                      <audio
                        ref={(element) => { mediaRef.current = element }}
                        className="audio-native"
                        controls
                        onPlay={() => setStatus('PLAYING')}
                        onPause={() => setStatus('PAUSED')}
                        onError={() => { setStatus('ERROR'); setError('مرورگر نتوانست فایل صوتی را پخش کند. فرمت و دسترسی منبع را بررسی کنید.') }}
                      />
                    </div>
                  ) : (
                    <video
                      ref={(element) => { mediaRef.current = element }}
                      className="media-element"
                      controls
                      playsInline
                      onPlay={() => setStatus('PLAYING')}
                      onPause={() => setStatus('PAUSED')}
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
              <button className="play-control" onClick={togglePlayback} disabled={!activeUrl || isPlaylist}>
                <span>{status === 'PLAYING' ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</span>
              </button>
              <div><strong>{activeUrl ? (isAudio ? 'Audio source' : 'Media source') : 'Nothing playing'}</strong><small>{activeUrl ? mediaLabel : 'Awaiting source'}</small></div>
            </div>
            <div className="control-right">
              <span className="control-quality"><Activity size={14} /> {status}</span>
              <button className="icon-button" aria-label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}><Volume2 size={18} /></button>
              <button className="icon-button" aria-label="Fullscreen" onClick={toggleFullscreen}><Maximize2 size={17} /></button>
            </div>
          </div>
        </div>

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
