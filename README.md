<div align="center">

# beam

### Direct file transfer, without the upload step.

A fast, private browser-to-browser file transfer built with WebRTC.

[Features](#features) · [Run locally](#run-locally) · [How it works](#how-it-works) · [Configuration](#configuration)

</div>

![Files selected and protected with a passcode](docs/screenshots/beam-ready.png)

## Product showcase

The screenshots below are captured from working application states—not static mockups.

### Share and transfer

| Secure link ready | Transfer in progress |
| --- | --- |
| ![Secure share link](docs/screenshots/beam-share.png) | ![Live transfer progress](docs/screenshots/beam-transfer.png) |

### Completion and receipt

| Sender confirmation | Recipient downloads |
| --- | --- |
| ![Sender transfer complete](docs/screenshots/beam-complete.png) | ![Recipient files received](docs/screenshots/beam-received.png) |

### Mobile

<p align="center"><img src="docs/screenshots/beam-mobile.png" alt="Active transfer on a mobile viewport" width="390" /></p>

## Why beam?

Most file-sharing tools upload your data before somebody else can download it. Beam uses an encrypted WebRTC data channel to move files directly between two browsers. The server coordinates the connection, but it never receives or stores the file contents.

## Features

- Direct, encrypted peer-to-peer transfers over WebRTC
- Multiple files in one transfer session
- Optional six-digit passcode gate
- Live per-file progress and connection feedback
- Duplicate file protection and drag-and-drop selection
- Responsive dark and light themes
- Ephemeral rooms with automatic cleanup
- No account and no server-side file storage

> [!NOTE]
> Beam has no application-defined file-size cap, but real limits still depend on browser memory, device resources, and network conditions. The included server uses public STUN servers; production deployments should configure a TURN server for reliable connectivity across restrictive networks.

## Run locally

### Requirements

- Node.js 18 or newer
- npm 9 or newer
- Two modern browsers or devices for testing a transfer

```bash
git clone https://github.com/k6w/p2p-transfer-app.git
cd p2p-transfer-app
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The signaling server runs on `http://localhost:3001`.

### Production build

```bash
npm run build
npm --workspace=frontend run preview
```

### Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start frontend and signaling server |
| `npm run dev:frontend` | Start only the Vite frontend |
| `npm run dev:backend` | Start only the signaling server |
| `npm run build` | Type-check and build the app |
| `npm --workspace=frontend run lint` | Lint the frontend |

## How it works

```text
Sender browser                 Signaling server                 Receiver browser
      │                               │                                │
      ├── create ephemeral room ─────►│                                │
      │◄─ room link ──────────────────┤                                │
      │                               │◄── join room from link ────────┤
      ├── offer + ICE ────────────────►│──────── offer + ICE ─────────►│
      │◄─ answer + ICE ────────────────│◄────── answer + ICE ──────────┤
      │                                                                │
      └════════ encrypted WebRTC data channel / file chunks ══════════►│
```

1. The sender selects files and creates an ephemeral room.
2. The recipient opens the share link.
3. Socket.IO relays WebRTC offer, answer, and ICE messages.
4. The browsers establish an encrypted data channel.
5. Files are streamed in chunks directly to the recipient.

The signaling server stores only temporary room and sanitized file metadata in memory. Rooms expire after 24 hours and empty rooms are removed after five minutes.

## Architecture

```text
.
├── frontend/   React 19, TypeScript, Vite, Tailwind, WebRTC client
└── backend/    Express, Socket.IO, in-memory room signaling
```

The monorepo uses npm workspaces. The frontend owns transfer orchestration and browser file reconstruction; the backend provides room discovery, participant limits, validation, rate limiting, and signaling relay.

## Configuration

### Frontend

Create `frontend/.env` when the signaling server is not running at its local default:

```env
VITE_API_URL=https://signal.example.com
```

### Backend

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | Signaling server port |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed frontend origin and share-link base URL |

For internet deployment, serve both apps over HTTPS and add your own TURN service to `iceServers` in `frontend/src/services/webrtc.ts`.

## Privacy and security

- WebRTC data channels are encrypted in transit with DTLS.
- File bytes are never sent to the signaling server.
- Passcodes travel only over the established peer data channel.
- Room IDs are random UUIDs and API input is validated.
- Room creation is rate-limited in memory.

This project has not undergone an independent security audit. Treat the bundled signaling service as a solid development foundation and review authentication, abuse controls, TURN credentials, observability, and deployment headers before exposing it publicly.

## Browser support

Beam targets current versions of Chrome, Edge, Firefox, and Safari with WebRTC data-channel support.

## License

MIT
