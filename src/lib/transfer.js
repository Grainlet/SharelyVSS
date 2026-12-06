import { BUFFER_HIGH, BUFFER_LOW, CHUNK_SIZE } from './config.js';
import { sanitizeFileName } from './format.js';

const FOLD_THRESHOLD = 16 * 1024 * 1024;

export class TransferEngine {
  /**
   * @param {RTCDataChannel} channel
   * @param {{
   *   onIncoming:(info:{id,name,size,type})=>void,
   *   onProgress:(id:string, bytes:number)=>void,
   *   onStatus:(id:string, patch:object)=>void
   * }} events
   */
  constructor(channel, events) {
    this.ch = channel;
    this.events = events;
    this.queue = []; 
    this.current = null; 
    this.awaitingAck = new Set();
    this.incoming = null;
    this.pumping = false;
    this.closed = false;

    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = BUFFER_LOW;
    this.onMessage = (e) => this.#handle(e.data);
    channel.addEventListener('message', this.onMessage);
  }

  enqueue(id, file) {
    this.queue.push({ id, file });
    this.#pump();
  }

  cancel(id) {
    const queuedAt = this.queue.findIndex((q) => q.id === id);
    if (queuedAt !== -1) {
      this.queue.splice(queuedAt, 1);
      this.events.onStatus(id, { status: 'cancelled' });
      return;
    }
    if (this.current?.id === id) {
      this.current.cancelled = true;
      this.#sendControl({ t: 'cancel', id });
      this.events.onStatus(id, { status: 'cancelled' });
      return;
    }
    if (this.awaitingAck.has(id)) {
      return;
    }
    if (this.incoming?.id === id) {
      this.#sendControl({ t: 'cancel', id });
      this.incoming = null;
      this.events.onStatus(id, { status: 'cancelled' });
    }
  }

  close(reason = 'Connection lost') {
    if (this.closed) return;
    this.closed = true;
    this.ch.removeEventListener('message', this.onMessage);
    const fail = (id) => this.events.onStatus(id, { status: 'failed', error: reason });
    this.queue.forEach((q) => fail(q.id));
    this.queue = [];
    if (this.current) {
      this.current.cancelled = true;
      fail(this.current.id);
    }
    this.awaitingAck.forEach(fail);
    this.awaitingAck.clear();
    if (this.incoming) {
      fail(this.incoming.id);
      this.incoming = null;
    }
  }


  async #pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length && !this.closed) {
        const job = this.queue.shift();
        await this.#sendFile(job);
      }
    } finally {
      this.pumping = false;
    }
  }

  async #sendFile(job) {
    const { id, file } = job;
    const cur = { id, file, cancelled: false };
    this.current = cur;
    const ch = this.ch;

    try {
      this.events.onStatus(id, { status: 'active' });
      this.#sendControl({ t: 'meta', id, name: file.name, size: file.size, type: file.type || '' });

      let offset = 0;
      while (offset < file.size) {
        if (cur.cancelled || this.closed || ch.readyState !== 'open') break;
        if (ch.bufferedAmount > BUFFER_HIGH) await this.#drain();
        if (cur.cancelled || this.closed || ch.readyState !== 'open') break;

        const buffer = await file.slice(offset, offset + CHUNK_SIZE).arrayBuffer();
        if (cur.cancelled || this.closed || ch.readyState !== 'open') break;
        if (buffer.byteLength === 0) throw new Error('The file could not be read.');

        ch.send(buffer);
        offset += buffer.byteLength;
        this.events.onProgress(id, Math.max(0, offset - ch.bufferedAmount));
      }

      if (cur.cancelled || this.closed) return;
      if (offset < file.size) throw new Error('Connection lost');

      this.awaitingAck.add(id);
      this.#sendControl({ t: 'end', id });
    } catch (err) {
      if (!cur.cancelled && !this.closed) {
        this.events.onStatus(id, { status: 'failed', error: friendlyError(err) });
        this.#sendControl({ t: 'cancel', id });
      }
    } finally {
      if (this.current === cur) this.current = null;
    }
  }

  #drain() {
    const ch = this.ch;
    return new Promise((resolve) => {
      const done = () => {
        ch.removeEventListener('bufferedamountlow', done);
        ch.removeEventListener('close', done);
        resolve();
      };
      ch.addEventListener('bufferedamountlow', done);
      ch.addEventListener('close', done);
      if (ch.bufferedAmount <= BUFFER_LOW) done();
    });
  }

  #sendControl(message) {
    if (this.ch.readyState !== 'open') return;
    try {
      this.ch.send(JSON.stringify(message));
    } catch {
      /* channel is closing; the close handler fails pending work */
    }
  }


  #handle(data) {
    if (typeof data === 'string') {
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.id !== 'string' || msg.id.length > 64) return;

      switch (msg.t) {
        case 'meta':
          return this.#onMeta(msg);
        case 'end':
          return this.#onEnd(msg.id);
        case 'done':
          if (this.awaitingAck.delete(msg.id)) this.events.onStatus(msg.id, { status: 'complete' });
          return;
        case 'cancel':
          return this.#onPeerCancel(msg.id);
        default:
      }
      return;
    }

    const inc = this.incoming;
    if (!inc || !(data instanceof ArrayBuffer)) return; 
    inc.pending.push(data);
    inc.pendingBytes += data.byteLength;
    inc.received += data.byteLength;

    if (inc.received > inc.size) {
      this.events.onStatus(inc.id, { status: 'failed', error: 'Received more data than expected.' });
      this.#sendControl({ t: 'cancel', id: inc.id });
      this.incoming = null;
      return;
    }
    if (inc.pendingBytes >= FOLD_THRESHOLD) {
      inc.parts.push(new Blob(inc.pending));
      inc.pending = [];
      inc.pendingBytes = 0;
    }
    this.events.onProgress(inc.id, inc.received);
  }

  #onMeta(msg) {
    if (!Number.isFinite(msg.size) || msg.size < 0 || typeof msg.name !== 'string') return;
    if (this.incoming) {
      
      this.events.onStatus(this.incoming.id, { status: 'failed', error: 'The sender stopped early.' });
    }
    const info = {
      id: msg.id,
      name: sanitizeFileName(msg.name),
      size: msg.size,
      type: typeof msg.type === 'string' ? msg.type.slice(0, 100) : '',
    };
    this.incoming = { ...info, received: 0, parts: [], pending: [], pendingBytes: 0 };
    this.events.onIncoming(info);
  }

  #onEnd(id) {
    const inc = this.incoming;
    if (!inc || inc.id !== id) return;
    this.incoming = null;
    if (inc.received !== inc.size) {
      this.events.onStatus(id, { status: 'failed', error: 'The file arrived incomplete.' });
      this.#sendControl({ t: 'cancel', id });
      return;
    }
    const blob = new Blob([...inc.parts, ...inc.pending], { type: inc.type || 'application/octet-stream' });
    this.events.onStatus(id, { status: 'complete', blob });
    this.#sendControl({ t: 'done', id });
  }

  #onPeerCancel(id) {
    if (this.incoming?.id === id) {
      this.incoming = null;
      this.events.onStatus(id, { status: 'cancelled', note: 'Cancelled by the sender.' });
    } else if (this.current?.id === id) {
      this.current.cancelled = true;
      this.events.onStatus(id, { status: 'cancelled', note: 'Declined by the receiver.' });
    } else if (this.awaitingAck.delete(id)) {
      this.events.onStatus(id, { status: 'failed', error: 'The receiver could not accept this file.' });
    }
  }
}

function friendlyError(err) {
  if (err?.name === 'NotReadableError' || err?.name === 'NotFoundError') {
    return 'The file could not be read. It may have been moved or changed.';
  }
  return err?.message || 'The transfer failed.';
}
