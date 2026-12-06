const OPEN_TIMEOUT_MS = 10_000;
const PING_INTERVAL_MS = 25_000;

export class Signaling {
  /**
   * @param {string} url
   * @param {{ onMessage:(msg:object)=>void, onClose:(info:{code:number, reason:string})=>void }} handlers
   */
  constructor(url, handlers) {
    this.url = url;
    this.handlers = handlers;
    this.ws = null;
    this.pingTimer = null;
    this.closedByUs = false;
  }

  open() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.url);
      this.ws = ws;

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.closedByUs = true;
        ws.close();
        reject(new Error('timeout'));
      }, OPEN_TIMEOUT_MS);

      ws.addEventListener('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        this.pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send('ping');
        }, PING_INTERVAL_MS);
        resolve();
      });

      ws.addEventListener('message', (event) => {
        if (typeof event.data !== 'string' || event.data === 'pong') return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg && typeof msg === 'object') this.handlers.onMessage(msg);
      });

      ws.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(new Error('socket-error'));
      });

      ws.addEventListener('close', (event) => {
        clearInterval(this.pingTimer);
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          reject(new Error('closed-before-open'));
          return;
        }
        if (!this.closedByUs) this.handlers.onClose({ code: event.code, reason: event.reason });
      });
    });
  }

  send(message) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
      return true;
    }
    return false;
  }

  get isOpen() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  close() {
    this.closedByUs = true;
    clearInterval(this.pingTimer);
    try {
      this.ws?.close(1000, 'leave');
    } catch {
      /* ignore */
    }
    this.ws = null;
  }
}
