<div align="center">

# Beam

**Files, straight across.**

Send files from your browser to theirs. No upload, no account.

**[beam.drwn.net](https://beam.drwn.net)**

<br>

<img src="docs/screenshots/transfer.webp" alt="A real transfer filmed from both ends: files are dropped on the left, the link opens on the right, and one line of light fills on both screens until the files arrive" width="100%">

<sub>A real 124 MB transfer between two browsers on one computer. You on the left, them on the right.</sub>

</div>

<br>

Drop your files, send the link, and watch the line fill. It shows what has actually arrived, not what has been sent, so when it reaches the other side, they have it.

## What it does

- **Goes straight to them.** Files travel browser to browser over WebRTC, encrypted on the way. No server stores them.
- **Arrives whole.** Every file is checked against its full size before Beam calls it received.
- **Takes a passcode.** One click adds a six-digit code. Five wrong tries close the link.
- **Survives a reload.** If they close the tab halfway, the same link starts again.
- **Works on a phone.** Same link, same line, nothing to install.

| | |
|:---:|:---:|
| <img src="docs/screenshots/many.webp" alt="24 files ready to send, in a scrolling list with an icon for each file type"> | <img src="docs/screenshots/link.webp" alt="The link to share, with a copy button and the passcode"> |
| Drop as many as you like | Send the link |
| <img src="docs/screenshots/their-code.webp" alt="The recipient is asked for the six-digit passcode"> | <img src="docs/screenshots/their-done.webp" alt="The files have arrived, with buttons to save them"> |
| They enter the code | It's theirs |

<div align="center">
<br>
<img src="docs/screenshots/phones.webp" alt="Beam on a phone: choosing files, sharing the link, sending, and saving the files" width="860">
</div>

## Run it

Requires [Bun](https://bun.sh) 1.3 or newer.

```bash
git clone https://github.com/k6w/p2p-transfer-app.git
cd p2p-transfer-app
bun install
bun run dev
```

Open [localhost:5173](http://localhost:5173), drop a file, and open the link in a second window.

| Command | What it does |
|---|---|
| `bun run dev` | Start the app and the signaling server |
| `bun run build` | Type-check and build the app into `frontend/dist/` |
| `bun run test` | Run the unit and server tests |
| `bun run e2e` | Send real files between two browser pages and compare every byte |
| `bun run lint` | Lint the frontend |

`bun run e2e` needs a browser once: `cd frontend && bunx playwright-core install chromium-headless-shell`.

## How it works

```mermaid
sequenceDiagram
    participant You
    participant Server as Signaling server
    participant Them
    You->>Server: Open a room
    Them->>Server: Join with the link
    Server-->>You: Introduce the two browsers
    Server-->>Them: Introduce the two browsers
    You->>Them: Files, directly
    Them->>You: What has arrived so far
```

1. **Introduce.** The signaling server passes a few connection messages between the two browsers. Only the browser that opened the room can offer files to it.
2. **Connect.** The browsers open a direct data channel. If there is a passcode, it is checked here, on your side.
3. **Send.** Files go across in order, in pieces of up to 64 KB. They report back what has arrived, and that report is what moves the line on both screens.

### What the server knows

| | |
|---|---|
| Your files | Never sees them |
| File names and sizes | Never sees them |
| The passcode | Knows only that there is one |
| The room | Keeps it for up to 24 hours |

## What it cannot do

- **Send while you are away.** Both tabs stay open until the line is full.
- **Resume halfway.** A broken transfer starts again from the beginning.
- **Reach everyone.** Some strict networks block direct connections. A TURN relay fixes that; Beam does not include one.
- **Hold endless files.** Beam sets no size limit, but their browser keeps the files until they are saved.
- **Send folders.** Zip them first.
- **Vouch for the server.** As with any WebRTC app, you trust the signaling server to introduce the right two browsers. Run your own if that matters to you. Beam has had no independent security audit.

## Put it online

**On Cloudflare**, the app and the signaling server run as one Worker. Put your own domain in `wrangler.jsonc` and in the `deploy` script in `package.json`, then run `bun run deploy`.

**Anywhere else**, host `frontend/dist/` as a static site that serves `index.html` for every path, and run `bun run start` in `backend/`. Serve both over HTTPS.

| Variable | For | Default | What it is |
|---|---|---|---|
| `VITE_API_URL` | Frontend build | `http://localhost:3001` | Address of the signaling server |
| `VITE_SITE_URL` | Frontend build | | Address of the app, so link previews find their image |
| `FRONTEND_URL` | Backend | `http://localhost:5173` | The app's address: the only origin allowed in, and the start of every link |
| `PORT` | Backend | `3001` | Port of the signaling server |

To add a TURN relay, put it in `ICE_SERVERS` in [`frontend/src/services/webrtc.ts`](frontend/src/services/webrtc.ts).

## Project layout

```
frontend/
  src/lib/transfer.ts      The file protocol, independent of WebRTC
  src/services/webrtc.ts   Signaling and the direct connection
  src/services/session.ts  What each side is doing: sending and receiving
  src/components/Light.tsx The line of light, one WebGL shader
  src/pages/               The sender's and the recipient's screens
  e2e/                     Browser transfers, screenshots and the film above
backend/
  src/server.js            Rooms and introductions, all in memory
  src/worker.js            The same, for Cloudflare Workers
```

## Credits

- **Type:** [Geist](https://vercel.com/font), SIL Open Font License.
- **Icons:** [Phosphor](https://phosphoricons.com), MIT.

## License

[MIT](LICENSE)
