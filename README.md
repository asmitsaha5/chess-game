<div align="center">

# ♟️ Chess Game

**A modern, full-stack Chess web application built with React, `chess.js`, Express, and Firebase — featuring a multi-tier AI opponent, local 2-player mode, customizable board themes, live move scrubbing, cloud match history, and an interactive replay viewer.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-chess--game--as.vercel.app-2ea44f?style=for-the-badge&logo=vercel)](https://chess-game-as.vercel.app/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![chess.js](https://img.shields.io/badge/chess.js-0.13-b58863?style=for-the-badge)](https://github.com/jhlywa/chess.js)
[![Express](https://img.shields.io/badge/Express-4.21-000000?style=for-the-badge&logo=express)](https://expressjs.com/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Cloud Run](https://img.shields.io/badge/Google%20Cloud%20Run-Serverless-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white)](https://cloud.google.com/run)

👉 **[Play Live on Vercel →](https://chess-game-as.vercel.app/)**

</div>

---

## ✨ Features

### 🎮 Gameplay & AI
- **vs Computer (3 Difficulty Tiers):** Play as White or Black against **Easy** (random legal moves), **Medium** (greedy 1-ply tactical scoring), or **Hard** (Minimax search with Alpha-Beta pruning).
- **vs Human (Local 2-Player):** Pass-and-play on the same device with selectable board orientation (White or Black at bottom).
- **Complete Chess Rules:** Full move validation, castling, *en passant*, check/checkmate, stalemate, threefold repetition, insufficient material, and an interactive **Pawn Promotion Picker** (Queen, Rook, Bishop, Knight).
- **Tactical Undo Limit:** Undo turns with a built-in **3-undo cap per match** (`3/3` counter badge).

### 🎨 Modern UI & Board Controls
- **Chess.com-Inspired Login & Setup Flow:** Clean entry modal to **Log In with Google** or **Play as Guest**, followed by a match setup dialog for display name, game mode, difficulty, and side selection.
- **3 Customizable Board Themes:** Switch instantly between **Classic**, **Ocean**, and **Forest** palettes with visual swatches, legal-move dot/ring indicators, selected-square rings, and last-move highlighting.
- **Live Move History Scrubbing:** Click any move chip in the move list or use `|◀`, `◀`, `▶`, and **Live** controls to inspect previous board states mid-game.
- **Captured Pieces & Status Panel:** Live turn/check/outcome status card alongside captured piece tracking for both sides.

### 🔐 Accounts, Analytics & Match Replay
- **Google Sign-In & Guest Mode:** One-click Google authentication via Firebase Auth (popup with automatic redirect fallback) or instant Guest sessions (Firebase Anonymous Auth with offline local fallback). Guests can upgrade to a Google account directly from the account menu.
- **Account Popover & Player Stats:** Top-right account menu displaying your profile, **Played / Won / Lost / Win %** statistics, and tabbed **My Matches** (with Win/Loss/Draw badges) and **Recent** public games.
- **Dual Local + Cloud Persistence:** Completed matches automatically save to browser `localStorage` (up to 30 recent games) for offline/guest play and sync to the backend API when connected.
- **Interactive Replay Viewer:** Open any completed match in a dedicated replay modal with `|◀`, `◀`, `▶`, `▶|` buttons and keyboard navigation (`←`, `→`, `Esc`).

---

## 🧠 How the AI Works

Each AI difficulty level uses a distinct move-selection strategy in [`frontend/src/game/ai.js`](frontend/src/game/ai.js):

| Level | Strategy |
|---|---|
| **Easy** | Picks a random legal move |
| **Medium** | Greedy 1-ply evaluation — scores captures, pawn promotions, checks (`+45`), and immediate checkmate (`100,000`) |
| **Hard** | Minimax with Alpha-Beta pruning (`HARD_DEPTH = 2` search over candidate moves) — minimizes the opponent's best reply while maximizing its own evaluation |

**Static Position Evaluation:**
- **Pawn:** `100` · **Knight:** `320` · **Bishop:** `330` · **Rook:** `500` · **Queen:** `900`
- **Checkmate:** `±100,000` · **Draw / Stalemate / Insufficient Material:** `0`

---

## 🛠️ Tech Stack

| Layer | Technologies | Purpose |
|---|---|---|
| **Frontend** | React 18, `chess.js`, `react-chessboard` | Interactive board, game logic, AI, themes, replay UI |
| **Authentication** | Firebase Auth (`firebase`) | Google Sign-In, Anonymous Guest Auth, ID tokens |
| **Backend API** | Node.js, Express 4, `firebase-admin` | Token verification, match persistence, player stats |
| **Database** | Cloud Firestore (Prod) / PostgreSQL 16 (Local) | Serverless document store or relational DB via `pg` |
| **Infrastructure** | Vercel, Google Cloud Run, Docker, Nginx | Static CDN hosting, auto-scaling API, local containers |

---

## 📡 API Endpoints

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | None | Service and active database (`firestore` or `postgres`) health check |
| `GET` | `/api/auth/status` | None | Reports whether server-side Google OAuth is enabled |
| `GET` | `/api/auth/google` | None | Starts server-side Google OAuth 2.0 login flow (adblocker-proof) |
| `GET` | `/api/auth/google/callback` | None | Handles Google OAuth callback and returns a signed session token |
| `GET` | `/api/auth/me` | Bearer Token | Returns the authenticated user profile |
| `GET` | `/api/games?limit=10` | None | Fetch recent public completed matches (`1–50`) |
| `GET` | `/api/games/:id` | None | Fetch a single match by ID (PGN, players, result) for replay |
| `GET` | `/api/me/games?limit=20` | Bearer Token | Fetch the authenticated user's match history (`1–50`) |
| `GET` | `/api/me/stats` | Bearer Token | Fetch the authenticated user's games played, wins, losses, draws, and win rate |
| `POST` | `/api/games` | Optional Bearer | Save a completed match (attaches to user profile & updates stats if signed in) |

---

## 📁 Project Structure

```text
chess-game/
├── backend/
│   ├── src/
│   │   ├── auth.js                 # Firebase Admin JWT verification & middleware
│   │   ├── db.js                   # Legacy DB helper
│   │   ├── server.js               # Express API routes & CORS configuration
│   │   └── store.js                # Dual-mode Cloud Firestore / PostgreSQL persistence
│   ├── Dockerfile                  # Production backend image (Cloud Run / Compose)
│   ├── package.json
│   └── .env.example
├── frontend/
│   ├── public/                     # HTML entry point & static assets
│   ├── src/
│   │   ├── api/games.js            # REST client with Firebase Bearer token injection
│   │   ├── assets/logo.png         # App brand mark
│   │   ├── components/
│   │   │   ├── App.js              # Main game loop, board state, live scrubbing & persistence
│   │   │   ├── AuthBar.js          # Account popover with stats & My Matches / Recent tabs
│   │   │   ├── GameOverModal.js    # End-of-game summary & Play Again modal
│   │   │   ├── GameReplayModal.js  # Move-by-move PGN replay modal with keyboard shortcuts
│   │   │   ├── GameSetup.js        # Display name, mode, difficulty & color selection dialog
│   │   │   ├── LoginScreen.js      # Google Sign-In & Guest entry screen
│   │   │   └── PromotionPicker.js  # Pawn promotion piece selector
│   │   ├── game/
│   │   │   ├── ai.js               # Easy, Medium, and Hard (Minimax + Alpha-Beta) AI
│   │   │   ├── boardStyles.js      # Classic, Ocean, and Forest themes + square highlights
│   │   │   └── chessUtils.js       # Status calculation, captured pieces & move-pair helpers
│   │   ├── styles/                 # App & base CSS stylesheets
│   │   ├── App.test.js             # React Testing Library component & flow tests
│   │   └── firebase.js             # Firebase Client SDK setup (Google & Guest auth)
│   ├── Dockerfile                  # Multi-stage Nginx production image
│   ├── nginx.conf                  # Reverse proxy (/api -> backend) & SPA fallback
│   ├── package.json
│   └── .env.example
├── docker-compose.yml              # Local full-stack stack (PostgreSQL + API + Nginx Web)
└── vercel.json                     # Vercel frontend build & output configuration
```

---

## 🚀 Run Locally

### Option 1: Frontend Only (Instant Start)
No backend or Firebase setup is required to play — Guest mode, AI, local 2-player, themes, and `localStorage` match history all work out of the box.

```bash
git clone https://github.com/asmitsaha5/chess-game.git
cd chess-game/frontend
npm install
npm start
```
Open [http://localhost:3000](http://localhost:3000).

To run the frontend unit tests:
```bash
cd frontend
npm test
```

### Option 2: Full-Stack with Docker Compose (Web + API + PostgreSQL)
Runs Nginx + React on port `8080`, the Express API on port `5000`, and PostgreSQL 16 with persistent volume storage (`postgres_data`):

```bash
docker compose up --build
```
Open [http://localhost:8080](http://localhost:8080).

### Environment Variables
Copy the example files before connecting Firebase or custom backends:
- Frontend: [`frontend/.env.example`](frontend/.env.example) (`REACT_APP_API_URL`, `REACT_APP_FIREBASE_*`)
- Backend: [`backend/.env.example`](backend/.env.example) (`PORT`, `CORS_ORIGIN`, `USE_FIRESTORE`, `FIREBASE_PROJECT_ID`, or PostgreSQL `PG*` / `DATABASE_URL`)

---

## ☁️ Zero-Cost Cloud Deployment Guide

This architecture runs within the **Google Cloud Always Free Tier** (Cloud Run, Cloud Firestore, Firebase Auth) paired with **Vercel** for the frontend.

### 1. Configure Firebase & Google Cloud
1. Create a project in the [Firebase Console](https://console.firebase.google.com/).
2. Navigate to **Authentication → Sign-in method** and enable **Google** (and optionally **Anonymous** for Firebase-backed Guest sessions).
3. Navigate to **Firestore Database → Create database**, start in **Production mode**, and pick a region (e.g., `us-central1`).
4. Under **Project Settings → General → Your apps**, register a Web App (`</>`) and save the `REACT_APP_FIREBASE_*` config values.

### 2. Deploy Backend to Google Cloud Run
From the repository root:

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID

# Build & push the backend container image
gcloud builds submit --tag gcr.io/YOUR_PROJECT_ID/chess-api ./backend

# Deploy to Cloud Run (scales to 0 when idle)
gcloud run deploy chess-api \
  --image gcr.io/YOUR_PROJECT_ID/chess-api \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars USE_FIRESTORE=true,FIREBASE_PROJECT_ID=YOUR_PROJECT_ID,CORS_ORIGIN=https://YOUR_FRONTEND_DOMAIN,GOOGLE_CLIENT_ID=YOUR_OAUTH_CLIENT_ID,GOOGLE_CLIENT_SECRET=YOUR_OAUTH_CLIENT_SECRET,SESSION_SECRET=YOUR_RANDOM_SECRET
```
Copy the resulting Cloud Run service URL (e.g., `https://chess-api-xyz-uc.a.run.app`), and add `https://chess-api-xyz-uc.a.run.app/api/auth/google/callback` to **Authorized redirect URIs** in your Google Cloud OAuth 2.0 Web Client.

### 3. Deploy Frontend on Vercel
Set these environment variables in your Vercel project settings (and add your Vercel domain to **Firebase Authentication → Settings → Authorized domains**):

```env
REACT_APP_API_URL=https://chess-api-xyz-uc.a.run.app
REACT_APP_FIREBASE_API_KEY=...
REACT_APP_FIREBASE_AUTH_DOMAIN=YOUR_PROJECT_ID.firebaseapp.com
REACT_APP_FIREBASE_PROJECT_ID=YOUR_PROJECT_ID
REACT_APP_FIREBASE_STORAGE_BUCKET=YOUR_PROJECT_ID.appspot.com
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=...
REACT_APP_FIREBASE_APP_ID=...
```
[`vercel.json`](vercel.json) is preconfigured to install and build `frontend/` into `frontend/build`.

---

## 🙋‍♂️ Author

**Asmit Saha** — [@asmitsaha5](https://github.com/asmitsaha5)
