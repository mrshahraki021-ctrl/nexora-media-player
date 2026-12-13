# NEXORA

**One Player. Every Stream.**

NEXORA is a premium, link-first universal media player for audio, video, playlists, and supported live streams.

## Project status

Early foundation — the first frontend shell and API health endpoint are being established. Playback support will be added incrementally and will depend on browser codecs, source headers, CORS policy, and stream compatibility.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Playback: native HTMLMediaElement, with HLS/DASH adapters planned
- Backend: Python, FastAPI
- Local persistence: browser storage (planned)

## Development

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

## Current scope

- Paste a media URL
- Basic source classification
- Responsive player workspace
- API health endpoint

## Important limitations

No player can guarantee playback of every URL or format. Playback may be limited by browser codec support, CORS, authentication, expiring URLs, DRM, and server configuration. NEXORA does not bypass DRM or access controls.

## License

Not yet specified.
