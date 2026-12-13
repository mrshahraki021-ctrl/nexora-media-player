import { useRef, useState } from 'react'
import {
  Activity, AudioLines, CircleHelp, Clapperboard, Film, Link2,
  ListMusic, Maximize2, MonitorPlay, Pause, Play, Radio,
  Settings2, ShieldCheck, Volume2, Waves, X
} from 'lucide-react'

type SourceKind = 'video' | 'audio' | 'stream' | 'playlist' | 'unknown'

function classifySource(value: string): SourceKind {
  const url = value.toLowerCase().split('?')[0]
  if (/\.(m3u8?|mpd)$/.test(url)) return 'stream'
  if (/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/.test(url)) return 'audio'
  if (/\.(mp4|webm|ogv|mov|m4v)$/.test(url)) return 'video'
  if (/\.(pls|xspf)$/.test(url)) return 'playlist'
  return 'unknown'
}

function App() {
  const [url, setUrl] = useState('')
  const [activeUrl, setActiveUrl] = useState('')
  const [kind, setKind] = useState<SourceKind>('unknown')
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const mediaRef = useRef<HTMLMediaElement>(null)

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
    setKind(classifySource(value))
    setActiveUrl(value)
    setPlaying(false)
  }

  const togglePlayback = async () => {
    const media = mediaRef.current
    if (!media) return
    if (media.paused) {
      try {
        await media.play()
        setPlaying(true)
      } catch {
        setError('مرورگر نتوانست این منبع را پخش کند. سازگاری فرمت و دسترسی منبع را بررسی کنید.')
      }
    } else {
      media.pause()
      setPlaying(false)
    }
  }

  const isAudio = kind === 'audio'
  const isPlaylist = kind === 'playlist'
  const isStream = kind === 'stream'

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
            <span className="player-resolution">AUTO DETECT</span>
          </div>
          <div className={`player-screen ${isAudio ? 'audio-screen' : ''}`}>
            {activeUrl ? (
              isPlaylist ? (
                <div className="empty-state"><ListMusic size={42} /><h3>Playlist source detected</h3><p>Playlist parsing will be enabled in an upcoming playback module.</p></div>
              ) : (
                <>
                  {isAudio ? (
                    <div className="audio-visual">
                      <div className="audio-orb"><AudioLines size={42} /></div>
                      <div className="audio-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
                      <span>AUDIO SOURCE</span>
                      <audio
                        ref={mediaRef as React.RefObject<HTMLAudioElement>}
                        className="audio-native"
                        src={activeUrl}
                        controls
                        onPlay={() => setPlaying(true)}
                        onPause={() => setPlaying(false)}
                        onError={() => setError('مرورگر نتوانست این فایل صوتی را پخش کند. فرمت و دسترسی منبع را بررسی کنید.')}
                      />
                    </div>
                  ) : (
                    <video
                      ref={mediaRef as React.RefObject<HTMLVideoElement>}
                      className="media-element"
                      src={!isStream || kind === 'unknown' ? activeUrl : undefined}
                      controls
                      playsInline
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onError={() => setError('پخش مستقیم ناموفق بود. ممکن است منبع به HLS/DASH engine، CORS یا کدک سازگار نیاز داشته باشد.')}
                    />
                  )}
                  <div className="source-chip"><span /> SOURCE READY</div>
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
            <div className="control-left"><button className="play-control" onClick={togglePlayback} disabled={!activeUrl || isPlaylist}><span>{playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</span></button><div><strong>{activeUrl ? (isAudio ? 'Audio source' : isStream ? 'Stream source' : 'Media source') : 'Nothing playing'}</strong><small>{activeUrl ? kind.toUpperCase() : 'Awaiting source'}</small></div></div>
            <div className="control-right"><span className="control-quality"><Activity size={14} /> {activeUrl ? 'SOURCE LOADED' : 'STANDBY'}</span><button className="icon-button" aria-label="Volume"><Volume2 size={18} /></button><button className="icon-button" aria-label="Fullscreen"><Maximize2 size={17} /></button></div>
          </div>
        </div>

        <div className="bottom-grid">
          <div className="info-card"><div className="info-icon"><Clapperboard size={18} /></div><div><strong>One unified player</strong><p>Audio, video, and live media in one workspace.</p></div></div>
          <div className="info-card"><div className="info-icon"><Activity size={18} /></div><div><strong>Playback intelligence</strong><p>Source detection and diagnostics, built to grow.</p></div></div>
          <div className="info-card"><div className="info-icon"><ShieldCheck size={18} /></div><div><strong>Built with care</strong><p>Direct playback where possible. No DRM bypass.</p></div></div>
        </div>
      </section>

      <footer><span>© 2026 NEXORA</span><span>ENGINEERED FOR THE FLOW <Waves size={13} /></span><span><CircleHelp size={13} /> EARLY ACCESS BUILD</span></footer>
    </main>
  )
}

export default App
