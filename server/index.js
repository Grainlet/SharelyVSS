
import { WebSocketServer, WebSocket } from "ws";

import {
  roomIds,
  createRoom,
  getRoom,
  joinRoom,
  removeSocket,
  expireRooms,
} from "./rooms.js";

const PORT = Number(process.env.SIGNAL_PORT || 3001);

const allowedOrigins = new Set(
  (
    process.env.ALLOWED_ORIGINS ||
    "http://localhost:5173,http://127.0.0.1:5173"
  )
    .split(",")
    .map((origin) => origin.trim())
);

const wss = new WebSocketServer({
  port: PORT,
  maxPayload: 16 * 1024,

  verifyClient: ({ origin }, done) => {
    done(Boolean(origin && allowedOrigins.has(origin)), 403);
  },
});

const messageWindows = new WeakMap();

function isRateLimited(socket) {
  const now = Date.now();
  let window = messageWindows.get(socket);

  if (!window || now - window.startedAt > 60_000) {
    window = {
      startedAt: now,
      count: 0,
    };
  }

  window.count += 1;
  messageWindows.set(socket, window);

  return window.count > 60;
}


function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function getRoomForSocket(socket) {
  for (const roomId of roomIds()) {
    const room = getRoom(roomId);

    if (
      room &&
      (room.sender === socket || room.receiver === socket)
    ) {
      return room;
    }
  }

  return null;
}

function relayToPeer(socket, message) {
  const room = getRoomForSocket(socket);

  if (!room) {
    send(socket, {
      type: "error",
      code: "NOT_IN_ROOM",
    });

    return;
  }

  const isSender = room.sender === socket;
  const peer = isSender ? room.receiver : room.sender;

  if (!peer || peer.readyState !== WebSocket.OPEN) {
    send(socket, {
      type: "error",
      code: "PEER_NOT_CONNECTED",
    });

    return;
  }

  send(peer, message);
}


wss.on("connection", (socket) => {
  socket.isAlive = true;
  socket.roomId = null;

  socket.on("pong", () => {
    socket.isAlive = true;
  });

  socket.on("message", (raw) => {
    // Rate limit
    if (isRateLimited(socket)) {
      send(socket, {
        type: "error",
        code: "RATE_LIMITED",
      });

      socket.close(1008, "Rate limit exceeded");
      return;
    }

    // Parse JSON
    let message;

    try {
      message = JSON.parse(raw.toString());
    } catch {
      send(socket, {
        type: "error",
        code: "INVALID_JSON",
      });

      return;
    }

    // Validate message
    if (
      !message ||
      typeof message !== "object" ||
      typeof message.type !== "string"
    ) {
      send(socket, {
        type: "error",
        code: "INVALID_MESSAGE",
      });

      return;
    }



    switch (message.type) {

      case "create-room": {
        if (socket.roomId) {
          send(socket, {
            type: "error",
            code: "ALREADY_IN_ROOM",
          });

          return;
        }

        const room = createRoom(socket);

        socket.roomId = room.id;

        send(socket, {
          type: "room-created",
          roomId: room.id,
          expiresAt: room.expiresAt,
        });

        break;
      }


      case "join-room": {
        if (socket.roomId) {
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

        const result = joinRoom(message.roomId, socket);

        if (!result.success) {
          send(socket, {
            type: "error",
            code: result.error,
          });

          return;
        }

        socket.roomId = message.roomId;

        send(socket, {
          type: "room-joined",
          roomId: message.roomId,
        });

        send(result.room.sender, {
          type: "peer-joined",
        });

        break;
      }


      case "public-key": {
        const room = getRoom(socket.roomId);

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

        relayToPeer(socket, message);

        break;
      }

      case "offer": {
        const room = getRoom(socket.roomId);

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (socket !== room.sender) {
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

        relayToPeer(socket, message);

        break;
      }


      case "answer": {
        const room = getRoom(socket.roomId);

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (socket !== room.receiver) {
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

        relayToPeer(socket, message);

        break;
      }
      case "ice-candidate": {
        const room = getRoom(socket.roomId);

        if (!room) {
          send(socket, {
            type: "error",
            code: "ROOM_NOT_FOUND",
          });

          return;
        }

        if (
          !message.candidate ||
          typeof message.candidate !== "object"
        ) {
          send(socket, {
            type: "error",
            code: "INVALID_CANDIDATE",
          });

          return;
        }

        relayToPeer(socket, message);

        break;
      }


      case "leave-room": {
        removeSocket(socket);
        socket.roomId = null;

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
  });

  socket.on("close", () => {
    removeSocket(socket);
  });

  socket.on("error", () => {
    removeSocket(socket);
  });
});


const heartbeat = setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.isAlive) {
      socket.terminate();
      continue;
    }

    socket.isAlive = false;
    socket.ping();
  }
}, 30_000);

const roomCleanup = setInterval(() => {
  expireRooms();
}, 10_000);


wss.on("close", () => {
  clearInterval(heartbeat);
  clearInterval(roomCleanup);
});

console.log(
  `SharelyVSS signaling server running on port ${PORT}`
);
