# Zhon Bet — Realtime Casino & Sportsbook

```
backend/    Express + Socket.IO API   -> http://localhost:6000  (all .env files live here)
frontend/   React + Vite + Tailwind   -> http://localhost:2000  (preview build: 2001)
```

## Run locally

```bash
# terminal 1
cd backend && npm install && npm run dev

# terminal 2
cd frontend && npm install && npm run dev
```

Open http://localhost:2000

- Config: `backend/.env` (copy from `backend/.env.example`): `PORT`, `CORS_ORIGINS`, `APP_URL`, `GEMINI_API_KEY`.
- CORS: the backend only accepts browser origins on ports **2000** and **2001**.
- The frontend proxies `/api` and `/socket.io` to the backend (see `frontend/vite.config.ts`).
