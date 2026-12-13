# NEXORA

**One Player. Every Stream.**

NEXORA is a premium, link-first web media player for direct audio/video URLs, adaptive streams, and remote playlists.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Native playback: HTMLAudioElement / HTMLVideoElement
- Adaptive streaming: Shaka Player (HLS and MPEG-DASH)
- Playlist parsing: built-in M3U, PLS, and XSPF parsers
- Backend foundation: Python, FastAPI
- Local persistence: browser localStorage for recent history, favorites, and playback position
- Adaptive playback controls: Shaka variant/quality selection and subtitle track selection
- Playback diagnostics: player state, stream type, resolution, duration, buffer, network and readiness state
- Playback speed controls, keyboard shortcuts, and Picture-in-Picture where supported
- External WebVTT subtitles for native playback and Shaka-managed adaptive streams
- Dynamic Shaka loading to reduce the initial application bundle

## Current playback support

- Direct audio and video URLs supported by the browser
- HLS manifests (`.m3u8`) through Shaka Player
- MPEG-DASH manifests (`.mpd`) through Shaka Player
- Remote M3U, PLS, and XSPF playlists
- Playlist queue with item selection, previous/next navigation, and automatic advance when a track ends
- Relative playlist entries resolved against the playlist URL

## Run locally

### Frontend

```bash
npm install
npm run dev
```

### Backend

```bash
cd backend
python -m venv .venv
# Activate the virtual environment, then:
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## Playlist behavior and limits

- Playlist documents are fetched directly by the browser; their host must permit cross-origin access through CORS.
- Playlist parsing is limited to 2 MB and 500 entries.
- Only HTTP and HTTPS media URLs are accepted. Embedded credentials and non-web protocols are rejected.
- Nested playlists are not expanded automatically; load a nested playlist URL separately.
- Recent history, favorites, and playback position are stored locally in the current browser.
- HLS manifests (`.m3u8`) are treated as adaptive streams, not ordinary M3U queues.

## Playback requirements and limitations

- Stream servers must permit browser access through appropriate CORS response headers.
- The browser must support the media codecs and Media Source Extensions required by the stream.
- Some URLs require cookies, authorization headers, referrer rules, or short-lived tokens that a plain URL input cannot provide.
- DRM-protected content and access controls are not bypassed.
- Playback of every URL, codec, container, or live source cannot be guaranteed.

The frontend attempts direct browser playback for ordinary media URLs and uses Shaka Player for HLS/DASH manifests. The API does not proxy media bytes.

## Security notes

The backend must not fetch arbitrary user-supplied URLs without strict SSRF protections. If server-side inspection is introduced, block loopback, private, link-local and reserved IP ranges, re-check DNS after redirects, restrict protocols and ports, and apply response-size and timeout limits.

## Project status

Early development. The responsive player shell, HLS/DASH playback integration, and remote playlist parsing/queue are implemented. Local history, favorites, playback-position persistence, adaptive variant selection, subtitle track selection, and basic playback diagnostics are implemented.
