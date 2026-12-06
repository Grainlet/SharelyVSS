const env = import.meta.env;

function signalingBase() {
  const configured = (env.VITE_SIGNALING_URL || '').trim().replace(/\/$/, '');
  if (configured) return configured.replace(/^http/, 'ws');
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}`;
}

export const SIGNALING_BASE = signalingBase();

export function getIceServers() {
  if (env.VITE_ICE_SERVERS) {
    try {
      const parsed = JSON.parse(env.VITE_ICE_SERVERS);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch {
      console.warn('VITE_ICE_SERVERS is not valid JSON; falling back to defaults.');
    }
  }
  const servers = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
  const turnUrls = (env.VITE_TURN_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (turnUrls.length && env.VITE_TURN_USERNAME && env.VITE_TURN_CREDENTIAL) {
    servers.push({ urls: turnUrls, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL });
  }
  return servers;
}

export const ROOM_CODE_LENGTH = 10;
export const ROOM_CODE_PATTERN = /^[2-9A-HJKMNP-Z]{10}$/;


export const CHUNK_SIZE = 64 * 1024;
export const BUFFER_HIGH = 4 * 1024 * 1024; 
export const BUFFER_LOW = 1 * 1024 * 1024; 
export const CONNECT_TIMEOUT_MS = 25_000;
