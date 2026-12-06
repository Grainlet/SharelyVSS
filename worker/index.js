import { Room } from './room.js';
export { Room };

const ROOM_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const ROOM_ID_LENGTH = 10;
const ROOM_ID_PATTERN = new RegExp(`^[${ROOM_ALPHABET}]{${ROOM_ID_LENGTH}}$`);

function generateRoomId() {
  const limit = 256 - (256 % ROOM_ALPHABET.length); 
  let id = '';
  const buf = new Uint8Array(32);
  while (id.length < ROOM_ID_LENGTH) {
    crypto.getRandomValues(buf);
    for (const byte of buf) {
      if (byte < limit && id.length < ROOM_ID_LENGTH) id += ROOM_ALPHABET[byte % ROOM_ALPHABET.length];
    }
  }
  return id;
}

function originAllowed(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return false; 
  const self = new URL(request.url).origin;
  if (origin === self) return true;
  const extra = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return extra.includes(origin);
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/health') return json({ ok: true });

    const isCreate = pathname === '/ws/create';
    const joinMatch = pathname.match(/^\/ws\/join\/([^/]+)$/);

    if (isCreate || joinMatch) {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return json({ error: 'Expected a WebSocket upgrade.' }, 426);
      }
      if (!originAllowed(request, env)) return json({ error: 'Origin not allowed.' }, 403);

      let roomId;
      if (isCreate) {
        roomId = generateRoomId();
      } else {
        roomId = decodeURIComponent(joinMatch[1]).toUpperCase();
        if (!ROOM_ID_PATTERN.test(roomId)) return roomErrorSocket('not-found');
      }

      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      const headers = new Headers(request.headers);
      headers.set('X-Room-Id', roomId);
      headers.set('X-Room-Mode', isCreate ? 'create' : 'join');
      return stub.fetch(new Request(request, { headers }));
    }

    if (pathname.startsWith('/ws/') || pathname.startsWith('/api/')) {
      return json({ error: 'Not found.' }, 404);
    }


    return env.ASSETS ? env.ASSETS.fetch(request) : json({ error: 'Not found.' }, 404);
  },
};

function roomErrorSocket(code) {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  server.send(JSON.stringify({ type: 'error', code }));
  server.close(4404, code);
  return new Response(null, { status: 101, webSocket: client });
}
