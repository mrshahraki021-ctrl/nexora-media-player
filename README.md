# NEXORA

**One Player. Every Stream.**

NEXORA is a premium, link-first web media player for direct audio/video URLs and supported adaptive streams.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Native playback: HTMLAudioElement / HTMLVideoElement
- Adaptive streaming: Shaka Player (HLS and MPEG-DASH)
- Backend foundation: Python, FastAPI
- Local persistence: planned

## Current playback support

- Direct audio and video URLs supported by the browser
- HLS manifests (`.m3u8`) through Shaka Player
- MPEG-DASH manifests (`.mpd`) through Shaka Player
- M3U, PLS and XSPF playlist parsing: planned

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

Early development. The responsive player shell and first HLS/DASH playback integration are in place; playlist parsing, diagnostics, history, and advanced stream controls remain planned.
