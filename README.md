# Chess Arena

A full-stack chess application with an AI opponent, local pass-and-play, and saved match replays. Built with Firebase, React, Express, and Node.js.

[Play the live demo](https://chess-game-as.vercel.app/)

## Features

- Three AI levels using random moves, greedy evaluation, and minimax with alpha-beta pruning.
- Local two-player games, legal move highlighting, pawn promotion, and per-player undo limits.
- Three board themes, move history navigation, and captured-piece tracking.
- Guest play and Google sign-in with match history, player statistics, and replay controls.
- Browser storage for recent completed games and Cloud Firestore for server persistence.

## Technology

| Layer | Tools |
| --- | --- |
| Frontend | React, chess.js, react-chessboard |
| Backend | Node.js, Express |
| Authentication | Firebase Auth, Google OAuth |
| Database | Cloud Firestore |
| Frontend hosting | Vercel |

## Run locally

Use Node.js 22 and npm.

### Frontend only

```bash
cd frontend
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000). Guest play, AI, local games, and browser history work without a backend.

### Full stack

1. Create a Firebase project and enable Cloud Firestore. For Google sign-in, enable the Google provider in Firebase Authentication.
2. Copy `backend/.env.example` to `backend/.env` and set your Firebase project ID. Configure application default credentials for the Firebase Admin SDK locally.
3. Copy `frontend/.env.example` to `frontend/.env.local` and enter your Firebase Web App settings. Leave `REACT_APP_API_URL` empty for the local development proxy.
4. Start the API from the repository root.

```bash
cd backend
npm ci
npm run dev
```

In another terminal, start the frontend.

```bash
cd frontend
npm ci
npm start
```

The API defaults to port 5000. The React development server proxies relative API requests to it. The backend also supports optional server-side Google OAuth through the variables in `backend/.env.example`.

## Testing and builds

```bash
cd frontend
npm test -- --watchAll=false
npm run build
```

Backend tests use Node's built-in test runner and can be run from `backend` with `node --test`.

## Project layout

```text
backend/
  src/          Express routes, authentication, and Firestore persistence
  test/         Backend tests
frontend/
  public/       HTML template and shared logo
  src/
    api/        API client
    components/ Game, account, setup, and replay UI
    game/       Chess utilities, board themes, and AI
    styles/     Application styles
vercel.json
```

## API overview

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check storage connectivity |
| GET | `/api/auth/status` | Check Google OAuth availability |
| GET | `/api/auth/me` | Get the signed-in profile |
| GET | `/api/games` | List recent games |
| GET | `/api/games/:id` | Retrieve a game |
| POST | `/api/games` | Save a completed game |
| GET | `/api/me/games` | List the signed-in player's games |
| GET | `/api/me/stats` | Get player statistics |

## Deployment

The frontend is configured for Vercel through `vercel.json`. Deploy the Node.js API to a compatible hosting service with Firebase Admin credentials and Firestore configured. Set `REACT_APP_API_URL` to the API URL and configure the deployed frontend origin and authentication settings using the environment examples.

## Author

[Asmit Saha](https://github.com/asmitsaha5)
