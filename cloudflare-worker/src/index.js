import { DurableObject } from "cloudflare:workers";

const ROOM_TTL = 5 * 60 * 1000;
const MAX_PAYLOAD = 16 * 1024;
const MAX_MESSAGES = 60;
const RATE_WINDOW = 60 * 1000;

function send(socket, payload) {
  try {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(payload));
    }
  } catch {
    // Socket may have disconnected.
  }
}

function generateRoomId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== "/ws") {
      return new Response("SharelyVSS signaling server", {
        status: 200,
      });
    }

    const origin = request.headers.get("Origin");

    const allowedOrigins = (
      env.ALLOWED_ORIGINS || ""
    )
      .split(",")
      .map((value) => value.trim());

    if (!origin || !allowedOrigins.includes(origin)) {
      return new Response("Origin not allowed", {
        status: 403,
      });
    }

    if (
      request.headers.get("Upgrade")?.toLowerCase() !==
      "websocket"
    ) {
      return new Response("WebSocket upgrade required", {
        status: 426,
      });
    }

    const id = env.SIGNALING_HUB.idFromName(
      "sharelyvss-global"
    );

    const hub = env.SIGNALING_HUB.get(id);

    return hub.fetch(request);
  },
};

export class SignalingHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
  }

  async fetch(request) {
    if (
      request.headers.get("Upgrade")?.toLowerCase() !==
      "websocket"
    ) {
      return new Response("Expected WebSocket", {
        status: 426,
      });
    }

    const pair = new WebSocketPair();

    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);

    server.serializeAttachment({
      roomId: null,
      role: null,
      expiresAt: null,
      rateStartedAt: Date.now(),
      rateCount: 0,
    });

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  getSockets() {
    return this.ctx.getWebSockets();
  }

  getAttachment(socket) {
    return socket.deserializeAttachment() || {};
  }

  updateAttachment(socket, changes) {
    const current = this.getAttachment(socket);

    socket.serializeAttachment({
      ...current,
      ...changes,
    });
  }

  getRoomSockets(roomId) {
    const sockets = this.getSockets();

    return sockets.filter((socket) => {
      return this.getAttachment(socket).roomId === roomId;
    });
  }

  async getActiveRoom(roomId) {
    if (!roomId) return null;

    const sockets = this.getRoomSockets(roomId);

    const sender = sockets.find((socket) => {
      return this.getAttachment(socket).role === "sender";
    });

    const receiver = sockets.find((socket) => {
      return this.getAttachment(socket).role === "receiver";
    });

    if (!sender) {
      return null;
    }

    const senderState = this.getAttachment(sender);

    if (
      senderState.expiresAt &&
      Date.now() >= senderState.expiresAt
    ) {
      await this.expireRoom(roomId);
      return null;
    }

    return {
      sender,
      receiver: receiver || null,
      expiresAt: senderState.expiresAt,
    };
  }

  async scheduleNextAlarm() {
    const expirations = [];

    for (const socket of this.getSockets()) {
      const state = this.getAttachment(socket);

      if (state.roomId && state.expiresAt) {
        expirations.push(state.expiresAt);
      }
    }

    if (expirations.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }

    await this.ctx.storage.setAlarm(
      Math.min(...expirations)
    );
  }

  async expireRoom(roomId) {
    const sockets = this.getRoomSockets(roomId);

    for (const socket of sockets) {
      send(socket, {
        type: "room-expired",
      });

      this.updateAttachment(socket, {
        roomId: null,
        role: null,
        expiresAt: null,
      });

      try {
        socket.close(1000, "Room expired");
      } catch {
        // Already disconnected.
      }
    }

    await this.scheduleNextAlarm();
  }

  async detachSocket(socket) {
    const state = this.getAttachment(socket);
    const roomId = state.roomId;

    if (!roomId) return;

    const peers = this.getRoomSockets(roomId);

    for (const peer of peers) {
      if (peer === socket) continue;

      send(peer, {
        type: "peer-disconnected",
      });

      this.updateAttachment(peer, {
        roomId: null,
        role: null,
        expiresAt: null,
      });
    }

    this.updateAttachment(socket, {
      roomId: null,
      role: null,
      expiresAt: null,
    });

    await this.scheduleNextAlarm();
  }

  async relayToPeer(socket, message, room) {
    const state = this.getAttachment(socket);

    if (!state.roomId || !state.role) {
      send(socket, {
        type: "error",
        code: "NOT_IN_ROOM",
      });

      return;
    }

    const peer =
      state.role === "sender"
        ? room.receiver
        : room.sender;

    if (!peer || peer.readyState !== 1) {
      send(socket, {
        type: "error",
        code: "PEER_NOT_CONNECTED",
      });

      return;
    }

    send(peer, message);
  }

  async webSocketMessage(socket, raw) {
    const now = Date.now();

    let state = this.getAttachment(socket);

    // Rate limiting
    if (
      !state.rateStartedAt ||
      now - state.rateStartedAt >= RATE_WINDOW
    ) {
      state.rateStartedAt = now;
      state.rateCount = 0;
    }

    state.rateCount += 1;

    socket.serializeAttachment(state);

    if (state.rateCount > MAX_MESSAGES) {
      send(socket, {
        type: "error",
        code: "RATE_LIMITED",
      });

      socket.close(1008, "Rate limit exceeded");
      return;
    }

    // Parse message
    let rawText;

    try {
      rawText =
        typeof raw === "string"
          ? raw
          : new TextDecoder().decode(raw);

      if (
        new TextEncoder().encode(rawText).byteLength >
        MAX_PAYLOAD
      ) {
        send(socket, {
          type: "error",
          code: "MESSAGE_TOO_LARGE",
        });

        socket.close(1009, "Message too large");
        return;
      }
    } catch {
      send(socket, {
        type: "error",
        code: "INVALID_JSON",
      });

      return;
    }

    let message;

    try {
      message = JSON.parse(rawText);
    } catch {
      send(socket, {
        type: "error",
        code: "INVALID_JSON",
      });

      return;
    }

    if (
      !message ||
      typeof message !== "object" ||
      Array.isArray(message) ||
      typeof message.type !== "string"
    ) {
      send(socket, {
        type: "error",
        code: "INVALID_MESSAGE",
      });

      return;
    }

    state = this.getAttachment(socket);

    switch (message.type) {
      case "create-room": {
        if (state.roomId) {
          send(socket, {
            type: "error",
            code: "ALREADY_IN_ROOM",
          });

          return;
        }

        const roomId = generateRoomId();
        const expiresAt = Date.now() + ROOM_TTL;

        this.updateAttachment(socket, {
          roomId,
          role: "sender",
          expiresAt,
        });

        await this.scheduleNextAlarm();

        send(socket, {
          type: "room-created",
          roomId,
          expiresAt,
        });

        break;
      }

      case "join-room": {
        if (state.roomId) {
          send(socket, {
            type: "error",
            code: "ALREADY_IN_ROOM",
          });

          return;
        }

        if (
          typeof message.roomId !== "string" ||
          !/^[a-f0-9]{32}$/.test(message.roomId)
        ) {
          send(socket, {
            type: "error",
            code: "INVALID_ROOM_ID",
          });

          return;
        }

        const room = await this.getActiveRoom(
          message.roomId
        );

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (room.sender.readyState !== 1) {
          send(socket, {
            type: "error",
            code: "SENDER_DISCONNECTED",
          });

          return;
        }

        if (room.receiver) {
          send(socket, {
            type: "error",
            code: "ROOM_FULL",
          });

          return;
        }

        this.updateAttachment(socket, {
          roomId: message.roomId,
          role: "receiver",
          expiresAt: room.expiresAt,
        });

        send(socket, {
          type: "room-joined",
          roomId: message.roomId,
        });

        send(room.sender, {
          type: "peer-joined",
        });

        break;
      }

      case "public-key": {
        const room = await this.getActiveRoom(
          state.roomId
        );

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (
          typeof message.publicKey !== "string" ||
          message.publicKey.length > 256 ||
          !/^[A-Za-z0-9_-]{87}$/.test(message.publicKey)
        ) {
          send(socket, {
            type: "error",
            code: "INVALID_PUBLIC_KEY",
          });

          return;
        }

        await this.relayToPeer(socket, message, room);
        break;
      }

      case "offer": {
        const room = await this.getActiveRoom(
          state.roomId
        );

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (state.role !== "sender") {
          send(socket, {
            type: "error",
            code: "INVALID_SIGNAL_SENDER",
          });

          return;
        }

        if (
          !message.description ||
          typeof message.description.sdp !== "string" ||
          message.description.sdp.length > 12_000
        ) {
          send(socket, {
            type: "error",
            code: "INVALID_DESCRIPTION",
          });

          return;
        }

        await this.relayToPeer(socket, message, room);
        break;
      }

      case "answer": {
        const room = await this.getActiveRoom(
          state.roomId
        );

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (state.role !== "receiver") {
          send(socket, {
            type: "error",
            code: "INVALID_SIGNAL_SENDER",
          });

          return;
        }

        if (
          !message.description ||
          typeof message.description.sdp !== "string" ||
          message.description.sdp.length > 12_000
        ) {
          send(socket, {
            type: "error",
            code: "INVALID_DESCRIPTION",
          });

          return;
        }

        await this.relayToPeer(socket, message, room);
        break;
      }

      case "ice-candidate": {
        const room = await this.getActiveRoom(
          state.roomId
        );

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (
          !message.candidate ||
          typeof message.candidate !== "object" ||
          Array.isArray(message.candidate)
        ) {
          send(socket, {
            type: "error",
            code: "INVALID_CANDIDATE",
          });

          return;
        }

        await this.relayToPeer(socket, message, room);
        break;
      }

      case "leave-room": {
        await this.detachSocket(socket);

        send(socket, {
          type: "room-left",
        });

        break;
      }

      default: {
        send(socket, {
          type: "error",
          code: "UNKNOWN_MESSAGE",
        });

        break;
      }
    }
  }

  async webSocketClose(socket) {
    await this.detachSocket(socket);
  }

  async webSocketError(socket) {
    await this.detachSocket(socket);
  }

  async alarm() {
    const roomIds = new Set();

    for (const socket of this.getSockets()) {
      const state = this.getAttachment(socket);

      if (state.roomId) {
        roomIds.add(state.roomId);
      }
    }

    for (const roomId of roomIds) {
      const room = await this.getActiveRoom(roomId);

      if (!room) continue;

      if (Date.now() >= room.expiresAt) {
        await this.expireRoom(roomId);
      }
    }

    await this.scheduleNextAlarm();
  }
}
