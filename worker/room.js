import { DurableObject } from 'cloudflare:workers';

const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_SDP_LENGTH = 16 * 1024;
const MAX_CANDIDATE_LENGTH = 2048;
const BUCKET_CAPACITY = 120; 
const BUCKET_REFILL_PER_SEC = 20;
const TOMBSTONE_MS = 60 * 60 * 1000;

const CLOSE = { NOT_FOUND: 4404, EXPIRED: 4410, FULL: 4409, BAD_REQUEST: 4400, RATE: 4429 };

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.buckets = new Map(); 
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  get waitingMs() {
    return (Number(this.env.WAITING_TIMEOUT_SECONDS) || 300) * 1000;
  }
  get sessionMs() {
    return (Number(this.env.SESSION_TIMEOUT_SECONDS) || 7200) * 1000;
  }

  async fetch(request) {
    const mode = request.headers.get('X-Room-Mode');
    const roomId = request.headers.get('X-Room-Id');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const meta = await this.ctx.storage.get('meta');

    if (mode === 'create') {
      if (meta) {

        return this.#reject(client, server, 'unavailable', CLOSE.BAD_REQUEST);
      }
      const expiresAt = Date.now() + this.waitingMs;
      await this.ctx.storage.put('meta', { id: roomId, state: 'open', expiresAt });
      await this.ctx.storage.setAlarm(expiresAt);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ role: 'host', sid: crypto.randomUUID() });
      server.send(JSON.stringify({ type: 'created', roomId, expiresAt }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (!meta) return this.#reject(client, server, 'not-found', CLOSE.NOT_FOUND);
    if (meta.state !== 'open') return this.#reject(client, server, 'expired', CLOSE.EXPIRED);
    if (this.ctx.getWebSockets().length >= 2) return this.#reject(client, server, 'full', CLOSE.FULL);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: 'guest', sid: crypto.randomUUID() });

    const expiresAt = Date.now() + this.sessionMs;
    await this.ctx.storage.put('meta', { ...meta, expiresAt });
    await this.ctx.storage.setAlarm(expiresAt);

    server.send(JSON.stringify({ type: 'joined', roomId: meta.id }));
    const host = this.#peerOf(server);
    if (host) host.send(JSON.stringify({ type: 'peer-joined' }));
    return new Response(null, { status: 101, webSocket: client });
  }

  #reject(client, server, code, closeCode) {
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: 'rejected', sid: crypto.randomUUID() });
    server.send(JSON.stringify({ type: 'error', code }));
    server.close(closeCode, code);
    return new Response(null, { status: 101, webSocket: client });
  }

  #peerOf(ws) {
    return this.ctx.getWebSockets().find((s) => s !== ws && s.deserializeAttachment()?.role !== 'rejected') || null;
  }

  #allow(sid) {
    const now = Date.now();
    const b = this.buckets.get(sid) || { tokens: BUCKET_CAPACITY, at: now };
    b.tokens = Math.min(BUCKET_CAPACITY, b.tokens + ((now - b.at) / 1000) * BUCKET_REFILL_PER_SEC);
    b.at = now;
    if (b.tokens < 1) {
      this.buckets.set(sid, b);
      return false;
    }
    b.tokens -= 1;
    this.buckets.set(sid, b);
    return true;
  }

  async webSocketMessage(ws, message) {
    const att = ws.deserializeAttachment();
    if (!att || att.role === 'rejected') return ws.close(CLOSE.BAD_REQUEST, 'rejected');

    if (typeof message !== 'string' || message.length > MAX_MESSAGE_BYTES) {
      return ws.close(1009, 'message too large');
    }
    if (!this.#allow(att.sid)) return ws.close(CLOSE.RATE, 'rate limit');

    let data;
    try {
      data = JSON.parse(message);
    } catch {
      return ws.close(CLOSE.BAD_REQUEST, 'invalid json');
    }

    const clean = sanitize(data);
    if (!clean) return ws.close(CLOSE.BAD_REQUEST, 'invalid message');

    const peer = this.#peerOf(ws);
    if (peer) peer.send(JSON.stringify({ type: 'signal', signal: clean }));

  }

  async webSocketClose(ws) {
    await this.#onGone(ws);
  }

  async webSocketError(ws) {
    await this.#onGone(ws);
  }

  async #onGone(ws) {
    const att = ws.deserializeAttachment();
    this.buckets.delete(att?.sid);
    if (!att || att.role === 'rejected') return;
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }

    const meta = await this.ctx.storage.get('meta');
    if (!meta || meta.state !== 'open') return;

    if (att.role === 'host') {
      await this.#end('host-left');
      return;
    }

    const expiresAt = Date.now() + this.waitingMs;
    await this.ctx.storage.put('meta', { ...meta, expiresAt });
    await this.ctx.storage.setAlarm(expiresAt);
    const host = this.#peerOf(ws);
    if (host) {
      host.send(JSON.stringify({ type: 'peer-left' }));
      host.send(JSON.stringify({ type: 'waiting', expiresAt }));
    }
  }

  async alarm() {
    const meta = await this.ctx.storage.get('meta');
    if (!meta) return;
    if (meta.state === 'ended') {
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.#end('expired');
  }

  async #end(reason) {
    const meta = (await this.ctx.storage.get('meta')) || {};
    await this.ctx.storage.put('meta', { ...meta, state: 'ended', reason });
    await this.ctx.storage.setAlarm(Date.now() + TOMBSTONE_MS);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(JSON.stringify({ type: 'room-closed', reason }));
        ws.close(CLOSE.EXPIRED, reason);
      } catch {
        /* socket already gone */
      }
    }
  }
}

function sanitize(data) {
  if (!data || typeof data !== 'object') return null;
  switch (data.type) {
    case 'offer':
    case 'answer': {
      const sdp = data.sdp;
      if (!sdp || sdp.type !== data.type || typeof sdp.sdp !== 'string' || sdp.sdp.length > MAX_SDP_LENGTH) return null;
      return { type: data.type, sdp: { type: sdp.type, sdp: sdp.sdp } };
    }
    case 'candidate': {
      const c = data.candidate;
      if (c === null) return { type: 'candidate', candidate: null }; 
      if (!c || typeof c.candidate !== 'string' || c.candidate.length > MAX_CANDIDATE_LENGTH) return null;
      const out = { candidate: c.candidate };
      if (typeof c.sdpMid === 'string' && c.sdpMid.length < 64) out.sdpMid = c.sdpMid;
      if (Number.isInteger(c.sdpMLineIndex) && c.sdpMLineIndex >= 0 && c.sdpMLineIndex < 16) {
        out.sdpMLineIndex = c.sdpMLineIndex;
      }
      return { type: 'candidate', candidate: out };
    }
    default:
      return null;
  }
}
