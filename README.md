# Zhon Bet — Realtime Casino & Sportsbook

A real-time gaming platform built as a university project, combining crash games, casino originals, slots and football betting with player, agent and administrator experiences.

> **Educational project.** It is not licensed for real-money gambling. An optional `DEMO_MODE` lets an administrator force the outcome of supported games for demonstrations. Rounds settled that way are flagged `operatorControlled` and are **not** fair or random. Leave it off for normal play.

## Features

- **Crash games** with live multiplayer rounds
- **Originals** — dice, limbo, coinflip, wheel, roulette, plinko, keno, mines, tower, hilo and Chicken Road
- **OpenPlay collection** — crash, hold, keno, slots, step and table games
- **Football betting** with refreshed fixtures and odds
- **Wallet** with deposit and withdrawal requests
- **Live chat** and real-time updates over Socket.IO
- **Agent and admin panels**
- **Fairness tools** for verifying supported rounds

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, PixiJS, GSAP, Motion |
| Backend | Node.js, TypeScript, Express, Socket.IO |
| Database | PostgreSQL (Neon) |
| Edge deployment | Cloudflare Workers (Hono) |

## Project Structure

```
├── backend/                  # API, game engines and Socket.IO server
│   ├── src/openplay/         # OpenPlay game modules
│   └── scripts/              # Return-to-player analysis
├── frontend/                 # React client
└── THIRD_PARTY_LICENSES.md
```

## Getting Started

### Prerequisites

Node.js 20+ and a PostgreSQL database.

```bash
# terminal 1
cd backend
cp .env.example .env     # then fill in your values
npm install
npm run dev              # http://localhost:6000

# terminal 2
cd frontend
npm install
npm run dev              # http://localhost:2000
```

The backend accepts browser origins on ports **2000** and **2001** (preview build). The frontend proxies `/api` and `/socket.io` to the backend; see `frontend/vite.config.ts`.

## Environment Variables

Set these in `backend/.env`:

| Variable | Purpose |
|---|---|
| `PORT`, `CORS_ORIGINS`, `APP_URL` | Server and origin settings |
| `DATABASE_URL` | PostgreSQL connection string |
| `ADMIN_PHONE`, `ADMIN_PASSWORD` | Administrator account |
| `FOOTBALL_DATA_API_BASE`, `FOOTBALL_DATA_API_KEY`, `SPORTS_REFRESH_MINUTES` | Football data from [football-data.org](https://www.football-data.org) |
| `DEMO_MODE` | Enables demo outcome control when `true` (default off) |

## Scripts

| Location | Command | Description |
|---|---|---|
| `backend` | `npm run dev` / `build` / `start` | Develop, build and run the API |
| `backend` | `npm run lint` / `npm test` | Run checks and the OpenPlay tests |
| `frontend` | `npm run dev` / `build` / `preview` | Develop, build and preview the client |
| `frontend` | `npm run lint` | Check TypeScript types |

## Licences

Third-party components are credited in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
