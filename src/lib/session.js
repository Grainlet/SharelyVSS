import { SIGNALING_BASE, ROOM_CODE_PATTERN, getIceServers } from './config.js';
import { normalizeCode, newId } from './format.js';
import { Signaling } from './signaling.js';
import { Peer } from './peer.js';
import { TransferEngine } from './transfer.js';

const PRE_ROOM_ERRORS = {
  'not-found': {
    field: true,
    title: 'Room not found',
    message: 'There is no room with that code. Check it and try again.',
  },
  expired: {
    field: true,
    title: 'This room has expired',
    message: 'Rooms close after a few minutes without a second person. Ask for a fresh link.',
  },
  full: {
    field: true,
    title: 'This room is already full',
    message: 'Rooms hold two people, and both places are taken.',
  },
  invalid: {
    field: true,
    title: 'That code doesn’t look right',
    message: 'Room codes are 10 characters, letters and numbers.',
  },
  unavailable: {
    title: 'Couldn’t create a room',
    message: 'Something went wrong on our side. Please try again.',
  },
  connection: {
    title: 'Couldn’t reach the sharing service',
    message: 'Check your internet connection and try again.',
  },
};

const TERMINAL = new Set(['complete', 'failed', 'cancelled']);

function initialState() {
  return {
    phase: 'idle',
    role: null,
    roomId: null,
    expiresAt: null,
    notice: null, 
    error: null, 
    route: null, 
    staged: [],
    stageNote: null,
    transfers: [],
  };
}

export class RoomSession {
  constructor() {
    this.state = initialState();
    this.listeners = new Set();
    this.files = new Map(); 
    this.signaling = null;
    this.peer = null;
    this.engine = null;
    this.emitTimer = null;
    this.snapshot = this.#build();
  }

  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;



  async create() {
    if (this.state.phase !== 'idle') return;
    this.#set({ phase: 'creating', role: 'host', error: null, notice: null });
    await this.#connect(`${SIGNALING_BASE}/ws/create`);
  }

  async join(rawCode) {
    if (this.state.phase !== 'idle') return;
    const code = normalizeCode(rawCode);
    if (!ROOM_CODE_PATTERN.test(code)) {
      this.#set({ error: PRE_ROOM_ERRORS.invalid });
      return;
    }
    this.#set({ phase: 'joining', role: 'guest', roomId: code, error: null, notice: null });
    await this.#connect(`${SIGNALING_BASE}/ws/join/${code}`);
  }

  leave() {
    this.#teardown();
    this.#revokeAll();
    this.files.clear();
    this.state = initialState();
    this.#emit();
  }

  dismissError() {
    if (this.state.error) this.#set({ error: null });
  }

  stageFiles(fileList, { skippedFolders = 0 } = {}) {
    if (this.state.phase !== 'connected') return;
    const added = [];
    for (const file of fileList) {
      const id = newId();
      this.files.set(id, file);
      added.push({ id, name: file.name, size: file.size, type: file.type });
    }
    const note = skippedFolders
      ? `${skippedFolders === 1 ? 'A folder was' : 'Folders were'} skipped. Folders can’t be sent directly; zip them first.`
      : null;
    this.#set({ staged: [...this.state.staged, ...added], stageNote: note });
  }

  unstage(id) {
    this.files.delete(id);
    this.#set({ staged: this.state.staged.filter((f) => f.id !== id), stageNote: null });
  }

  sendStaged() {
    if (this.state.phase !== 'connected' || !this.engine || !this.state.staged.length) return;
    const now = Date.now();
    const entries = this.state.staged.map((f) => ({
      id: f.id,
      direction: 'out',
      name: f.name,
      size: f.size,
      type: f.type,
      status: 'queued',
      transferred: 0,
      speed: 0,
      error: null,
      note: null,
      url: null,
      addedAt: now,
    }));
    const queue = this.state.staged.map((f) => [f.id, this.files.get(f.id)]);
    this.#set({ staged: [], stageNote: null, transfers: [...this.state.transfers, ...entries] });
    for (const [id, file] of queue) {
      this.files.delete(id);
      this.engine.enqueue(id, file);
    }
  }

  cancelTransfer(id) {
    this.engine?.cancel(id);
  }

  removeTransfer(id) {
    const t = this.state.transfers.find((x) => x.id === id);
    if (!t || !TERMINAL.has(t.status)) return;
    if (t.url) URL.revokeObjectURL(t.url);
    this.#set({ transfers: this.state.transfers.filter((x) => x.id !== id) });
  }

  clearFinished() {
    const keep = [];
    for (const t of this.state.transfers) {
      if (TERMINAL.has(t.status)) {
        if (t.url) URL.revokeObjectURL(t.url);
      } else keep.push(t);
    }
    this.#set({ transfers: keep });
  }

  hasActiveTransfers() {
    return this.state.transfers.some((t) => !TERMINAL.has(t.status));
  }

  async #connect(url) {
    const signaling = new Signaling(url, {
      onMessage: (msg) => this.#onSignal(msg),
      onClose: (info) => this.#onSocketClose(info),
    });
    this.signaling = signaling;
    try {
      await signaling.open();
    } catch {
      if (this.signaling === signaling) this.#preRoomError('connection');
    }
  }

  #onSignal(msg) {
    switch (msg.type) {
      case 'created':
        this.#set({ phase: 'waiting', roomId: msg.roomId, expiresAt: msg.expiresAt });
        break;
      case 'joined':
        this.#set({ phase: 'connecting', roomId: msg.roomId });
        this.#startPeer(false);
        break;
      case 'peer-joined':
        this.#set({ phase: 'connecting', notice: null, expiresAt: null });
        this.#startPeer(true);
        break;
      case 'waiting':
        this.#set({ expiresAt: msg.expiresAt });
        break;
      case 'peer-left':
        this.#onPeerLeft();
        break;
      case 'signal':
        this.peer?.handleSignal(msg.signal);
        break;
      case 'error':
        this.#preRoomError(PRE_ROOM_ERRORS[msg.code] ? msg.code : 'connection');
        break;
      case 'room-closed':
        this.#onRoomClosed(msg.reason);
        break;
      default:
    }
  }

  #onSocketClose() {
    const { phase } = this.state;
    if (phase === 'creating' || phase === 'joining') return this.#preRoomError('connection');
    if (phase === 'waiting' || phase === 'connecting') {
      this.#teardown();
      this.#set({
        phase: 'failed',
        notice: {
          tone: 'error',
          title: 'Lost contact with the sharing service',
          message: 'Your connection to the room dropped before anyone joined. Leave and start again.',
        },
      });
    }
  }

  #onRoomClosed(reason) {
    const { phase } = this.state;
    const live = phase === 'connected' || phase === 'reconnecting';
    if (live && reason !== 'host-left') return; // signaling is no longer needed
    this.#teardown();
    const messages = {
      expired: ['This room has expired', 'Nobody joined in time. Create a new room to try again.'],
      'host-left': ['The host closed the room', 'The person who created this room has left.'],
    };
    const [title, message] = messages[reason] || ['The room has closed', 'This room is no longer available.'];
    this.#set({ phase: 'disconnected', notice: { tone: 'error', title, message } });
  }

  #onPeerLeft() {
    if (this.state.role !== 'host') return;
    clearTimeout(this.graceTimer);
    this.#closePeer('The other person left');
    this.#set({
      phase: 'waiting',
      route: null,
      staged: [],
      notice: {
        tone: 'info',
        title: 'The other person left',
        message: 'The room stays open, so they can rejoin with the same code until it expires.',
      },
    });
    this.files.clear();
  }

  #preRoomError(code) {
    this.#teardown();
    this.state = { ...initialState(), error: PRE_ROOM_ERRORS[code] || PRE_ROOM_ERRORS.connection };
    this.#emit();
  }


  #startPeer(isHost) {
    this.#closePeer('Connection reset');
    const peer = new Peer({
      isHost,
      iceServers: getIceServers(),
      sendSignal: (signal) => this.signaling?.send(signal),
      onStatus: (status) => this.#onPeerStatus(peer, status),
      onChannel: (channel) => this.#onChannel(peer, channel),
    });
    this.peer = peer;
    if (isHost) peer.start().catch(() => this.#onPeerStatus(peer, 'failed'));
  }

  #onChannel(peer, channel) {
    if (peer !== this.peer || this.engine?.ch === channel) return;
    this.engine?.close();
    this.engine = new TransferEngine(channel, {
      onIncoming: (info) => this.#onIncoming(info),
      onProgress: (id, bytes) => this.#onProgress(id, bytes),
      onStatus: (id, patch) => this.#onTransferStatus(id, patch),
    });
  }

  #onPeerStatus(peer, status) {
    if (peer !== this.peer) return;
    if (status === 'connected') {
      this.#set({ phase: 'connected', notice: null, expiresAt: null });
      peer.getRoute().then((route) => {
        if (peer === this.peer) this.#set({ route });
      });
    } else if (status === 'reconnecting') {
      this.#set({
        phase: 'reconnecting',
        notice: { tone: 'info', title: 'Reconnecting…', message: 'The connection dropped. Trying to restore it.' },
      });
    } else if (status === 'failed') {
      const wasLive = this.state.phase === 'connected' || this.state.phase === 'reconnecting';

      if (wasLive && this.state.role === 'host' && this.signaling?.isOpen) {
        this.#closePeer('Connection lost');
        this.files.clear();
        this.#set({ phase: 'reconnecting', route: null, staged: [], notice: null });
        clearTimeout(this.graceTimer);
        this.graceTimer = setTimeout(() => {
          if (this.state.phase !== 'reconnecting' || this.peer) return;
          this.signaling?.close();
          this.signaling = null;
          this.#set({
            phase: 'disconnected',
            notice: {
              tone: 'error',
              title: 'The other person disconnected',
              message: 'The connection was lost. Any unfinished transfers were stopped.',
            },
          });
        }, 2500);
        return;
      }

      this.#closePeer('Connection lost');
      this.signaling?.close();
      this.signaling = null;
      this.#set({
        phase: wasLive ? 'disconnected' : 'failed',
        route: null,
        staged: [],
        notice: wasLive
          ? {
              tone: 'error',
              title: 'The other person disconnected',
              message: 'The connection was lost. Any unfinished transfers were stopped.',
            }
          : {
              tone: 'error',
              title: 'Couldn’t connect directly',
              message:
                'A direct connection couldn’t be established. Some corporate, school and mobile networks block this. Try a different network or ask them to.',
            },
      });
      this.files.clear();
    }
  }

  #closePeer(reason) {
    this.engine?.close(reason);
    this.engine = null;
    this.peer?.close();
    this.peer = null;
  }



  #onIncoming(info) {
    this.#set({
      transfers: [
        ...this.state.transfers,
        {
          ...info,
          direction: 'in',
          status: 'active',
          transferred: 0,
          speed: 0,
          error: null,
          note: null,
          url: null,
          addedAt: Date.now(),
        },
      ],
    });
  }

  #onProgress(id, bytes) {
    const t = this.state.transfers.find((x) => x.id === id);
    if (!t || TERMINAL.has(t.status)) return;
    const now = performance.now();
    const next = Math.min(t.size, Math.max(t.transferred, bytes));
    if (t._sampleAt === undefined) {
      t._sampleAt = now;
      t._sampleBytes = next;
    } else if (now - t._sampleAt >= 700) {
      const instant = ((next - t._sampleBytes) / (now - t._sampleAt)) * 1000;
      t.speed = t.speed ? t.speed * 0.6 + instant * 0.4 : instant;
      t._sampleAt = now;
      t._sampleBytes = next;
    }
    t.transferred = next;
    this.#scheduleEmit();
  }

  #onTransferStatus(id, patch) {
    const t = this.state.transfers.find((x) => x.id === id);
    if (!t || TERMINAL.has(t.status)) return;
    const { blob, ...rest } = patch;
    Object.assign(t, rest);
    if (blob) t.url = URL.createObjectURL(blob);
    if (patch.status === 'complete') t.transferred = t.size;
    if (TERMINAL.has(patch.status)) t.speed = 0;
    this.#set({ transfers: [...this.state.transfers] });
  }


  #teardown() {
    clearTimeout(this.emitTimer);
    clearTimeout(this.graceTimer);
    this.emitTimer = null;
    this.#closePeer('Connection closed');
    this.signaling?.close();
    this.signaling = null;
  }

  #revokeAll() {
    for (const t of this.state.transfers) if (t.url) URL.revokeObjectURL(t.url);
  }

  #set(patch) {
    this.state = { ...this.state, ...patch };
    this.#emit();
  }

  #scheduleEmit() {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.#emit();
    }, 100);
  }

  #emit() {
    this.snapshot = this.#build();
    this.listeners.forEach((l) => l());
  }

  #build() {
    return { ...this.state, transfers: this.state.transfers.map((t) => ({ ...t })) };
  }
}
