# SharelyVSS

Peer-to-peer file sharing between two browsers. One person creates a room, the other joins with a code or link, and files travel directly between them over a WebRTC data channel. A small Cloudflare Worker only helps the two browsers find each other. It never sees a file.

**Connect. Share. Done.**

**INSPIRED FROM TOFFEESHARE!**

## How it works

```
 Browser A (host)                Cloudflare Worker + Room DO              Browser B (guest)
      │  WS /ws/create  ───────────────►  creates room, returns code
      │                                         ◄─────────────  WS /ws/join/CODE
      │  ◄── peer-joined                         joined ──►
      │  SDP offer ──────────────────── relay ───────────────►
      │  ◄──────────────────────────── relay ──── SDP answer
      │  ICE candidates ◄──────────────relay──────────────► ICE candidates
      │
      └══════════════ RTCDataChannel (DTLS-encrypted, direct) ══════════════┘
                              files flow here only
```

- **Signaling** is a Worker (`worker/index.js`) plus one Durable Object per room (`worker/room.js`). It relays only SDP offers/answers and ICE candidates.
- **Rooms** hold at most two sockets. Room codes are 10 characters from a 31-letter unambiguous alphabet (~49 bits), generated with `crypto.getRandomValues` and rejection sampling.
- **Expiry**: a room waiting for a guest expires after 5 minutes (`WAITING_TIMEOUT_SECONDS`). Once someone joins, signaling stays available for up to 2 hours (`SESSION_TIMEOUT_SECONDS`). Ended rooms leave a short tombstone so late joiners see "expired", then storage is wiped.
- **Transfers** are chunked (64 KiB) and read from disk with `File.slice()`. The sender pauses on `bufferedAmount` backpressure, so memory stays flat. Sender progress is bytes handed to the channel minus bytes still buffered, and a transfer is marked *Sent* only after the receiver confirms it assembled a file of the right size. The receiver folds chunks into Blobs every 16 MB so very large files don't sit in the JS heap.
- **Not implemented, deliberately**: resuming an interrupted transfer. If the connection drops, unfinished transfers are marked failed.

## Project layout

```
worker/
  index.js          Worker entry: routing, origin check, room id generation
  room.js           Room Durable Object: pairing, validation, rate limit, expiry
src/
  lib/
    signaling.js    WebSocket client for the Worker
    peer.js         RTCPeerConnection: offer/answer, ICE, reconnect/ICE restart
    transfer.js     Chunked file protocol with backpressure
    session.js      Orchestrates all of the above; the single source of UI state
  hooks/useRoomSession.js
  components/       Landing, RoomView, WaitingPanel, SendPanel, TransferList, ...
  styles/           tokens.css, base.css, app.css
```

## Run locally

```bash
npm install
npm run build
npm run dev:worker        # Worker + built frontend at http://localhost:8787
```

For frontend hot reload, run `npm run dev:worker` in one terminal and `npm run dev` in another, then open http://localhost:5173 (Vite proxies `/ws` to the Worker; `.dev.vars` allows that origin).

To test with two participants, open the app in two different browser windows (or one normal and one private window).

## Deploy (free tier)

One command deploys the frontend and signaling together on Cloudflare Workers, which has a free plan that includes SQLite-backed Durable Objects:

```bash
npx wrangler login
npm run deploy
```

The Worker serves the built `dist/` folder as static assets and handles `/ws/*` itself, so everything is same-origin and no CORS or extra hosting is needed. If you host the frontend elsewhere, set `VITE_SIGNALING_URL` at build time and add that origin to `ALLOWED_ORIGINS` in `wrangler.toml`.

## Connectivity and TURN

WebRTC connects directly when it can. By default the app uses public STUN servers, which is enough for most home and office networks. Some networks (symmetric NAT, strict corporate or school firewalls, some mobile carriers) cannot form a direct path, and for those a TURN relay is required. Without one, the app shows "Couldn't connect directly" rather than pretending.

To add TURN, set these at build time (see `.env.example`):

```
VITE_TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
VITE_TURN_USERNAME=...
VITE_TURN_CREDENTIAL=...
```

Note that these values are shipped to every visitor's browser, so use a relay account with limits, or generate short-lived credentials. The UI states when a transfer is going through a relay.

## Security notes

- File contents never touch the Worker, and nothing is stored server-side beyond room metadata.
- Transport encryption is WebRTC's built-in DTLS. There is no additional application-layer encryption, and none is claimed.
- The Worker rejects WebSocket handshakes from origins other than its own and `ALLOWED_ORIGINS`, caps messages at 16 KB, rebuilds every relayed message from whitelisted fields, and applies a per-socket token bucket.
- Whoever has the room code while it is open can join it, so share it only with the person you intend. A third person is refused once two are present.
- Not included: per-IP rate limiting of room creation. On Cloudflare you can add this with a [Rate Limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) in front of `/ws/create`.
- Received files are held in browser memory/blob storage until downloaded or removed, so extremely large files depend on the receiving device's capacity.
- Folders cannot be sent directly; zip them first.


