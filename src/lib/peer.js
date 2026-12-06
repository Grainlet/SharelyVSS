import { CONNECT_TIMEOUT_MS } from './config.js';

const DISCONNECT_GRACE_MS = 3_000;
const RECONNECT_GIVE_UP_MS = 20_000;

export class Peer {
  constructor({ isHost, iceServers, sendSignal, onStatus, onChannel }) {
    this.isHost = isHost;
    this.sendSignal = sendSignal;
    this.onStatus = onStatus;
    this.onChannel = onChannel;
    this.channel = null;
    this.status = 'connecting';
    this.closed = false;
    this.pendingCandidates = [];
    this.remoteReady = false;
    this.restartTried = false;
    this.timers = new Map();

    this.pc = new RTCPeerConnection({ iceServers });
    this.pc.addEventListener('icecandidate', (e) => {
      this.sendSignal({
        type: 'candidate',
        candidate: e.candidate ? e.candidate.toJSON() : null,
      });
    });
    this.pc.addEventListener('connectionstatechange', () => this.#evaluate());
    this.pc.addEventListener('iceconnectionstatechange', () => this.#evaluate());

    if (!isHost) {
      this.pc.addEventListener('datachannel', (e) => this.#attachChannel(e.channel));
    }

    this.#later(CONNECT_TIMEOUT_MS, () => {
      if (this.status === 'connecting') this.#setStatus('failed');
    });
  }

  async start() {
    if (!this.isHost) return;
    this.#attachChannel(this.pc.createDataChannel('files', { ordered: true }));
    await this.#sendOffer();
  }

  async handleSignal(signal) {
    if (this.closed) return;
    try {
      if (signal.type === 'offer' && !this.isHost) {
        await this.pc.setRemoteDescription(signal.sdp);
        await this.#flushCandidates();
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        this.sendSignal({ type: 'answer', sdp: this.pc.localDescription.toJSON() });
      } else if (signal.type === 'answer' && this.isHost) {
        await this.pc.setRemoteDescription(signal.sdp);
        await this.#flushCandidates();
      } else if (signal.type === 'candidate') {
        if (!this.remoteReady) {
          this.pendingCandidates.push(signal.candidate);
        } else if (signal.candidate) {
          await this.pc.addIceCandidate(signal.candidate);
        }
      }
    } catch (err) {
      console.warn('Signal handling failed', err);
      this.#setStatus('failed');
    }
  }

  async getRoute() {
    try {
      const stats = await this.pc.getStats();
      let pair = null;
      stats.forEach((r) => {
        if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId);
      });
      if (!pair) {
        stats.forEach((r) => {
          if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r;
        });
      }
      if (!pair) return null;
      const local = stats.get(pair.localCandidateId);
      const remote = stats.get(pair.remoteCandidateId);
      return local?.candidateType === 'relay' || remote?.candidateType === 'relay' ? 'relay' : 'direct';
    } catch {
      return null;
    }
  }

  close() {
    this.closed = true;
    this.timers.forEach((id) => clearTimeout(id));
    this.timers.clear();
    try {
      this.channel?.close();
    } catch {
      /* ignore */
    }
    try {
      this.pc.close();
    } catch {
      /* ignore */
    }
  }


  async #sendOffer(options) {
    const offer = await this.pc.createOffer(options);
    await this.pc.setLocalDescription(offer);
    this.sendSignal({ type: 'offer', sdp: this.pc.localDescription.toJSON() });
  }

  async #flushCandidates() {
    this.remoteReady = true;
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const c of queued) {
      if (c) await this.pc.addIceCandidate(c);
    }
  }

  #attachChannel(channel) {
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.addEventListener('open', () => {
      this.onChannel(channel);
      this.#evaluate();
    });
    channel.addEventListener('close', () => {
      if (!this.closed && this.channel === channel) this.#setStatus('failed');
    });
    channel.addEventListener('error', () => {
      /* the close event follows; handled there */
    });
    if (channel.readyState === 'open') {
      this.onChannel(channel);
      this.#evaluate();
    }
  }

  #evaluate() {
    if (this.closed) return;
    const state = this.pc.connectionState;
    const channelOpen = this.channel?.readyState === 'open';

    if (state === 'connected' && channelOpen) {
      this.restartTried = false;
      this.#clearTimer('grace');
      this.#clearTimer('giveup');
      this.#setStatus('connected');
    } else if (state === 'disconnected' && this.status === 'connected') {
      this.#setStatus('reconnecting');
      this.#later(DISCONNECT_GRACE_MS, () => this.#tryRestart(), 'grace');
      this.#later(RECONNECT_GIVE_UP_MS, () => {
        if (this.status === 'reconnecting') this.#setStatus('failed');
      }, 'giveup');
    } else if (state === 'failed') {
      if (this.status === 'connected' || this.status === 'reconnecting') {
        this.#setStatus('reconnecting');
        this.#tryRestart();
      } else {
        this.#setStatus('failed');
      }
    } else if (state === 'closed') {
      this.#setStatus('failed');
    }
  }

  #tryRestart() {
    if (this.closed || this.status === 'connected') return;
    if (!this.isHost) return; 
    if (this.restartTried) {
      this.#setStatus('failed');
      return;
    }
    this.restartTried = true;
    this.pc.restartIce();
    this.#sendOffer({ iceRestart: true }).catch(() => this.#setStatus('failed'));
  }

  #setStatus(status) {
    if (this.closed || this.status === status) return;
    if (this.status === 'failed') return;
    this.status = status;
    this.onStatus(status);
  }

  #later(ms, fn, key = Symbol('timer')) {
    this.#clearTimer(key);
    const id = setTimeout(() => {
      this.timers.delete(key);
      fn();
    }, ms);
    this.timers.set(key, id);
  }

  #clearTimer(key) {
    const id = this.timers.get(key);
    if (id !== undefined) {
      clearTimeout(id);
      this.timers.delete(key);
    }
  }
}
