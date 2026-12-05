import { randomBytes } from "node:crypto";
const ROOM_TTL = 5 * 60 * 1000;
const rooms = new Map();

function generateRoomId() {
  return randomBytes(16).toString("hex");
}

export function createRoom(sender) {
  const roomId = generateRoomId();

  const room = {
    id: roomId,
    sender,
    receiver: null,
    createdAt: Date.now(),
    expiresAt: Date.now() + ROOM_TTL,
  };

  rooms.set(roomId, room);
  return room;
}

export function getRoom(roomId) {
  const room = rooms.get(roomId);
  if (!room) return null;
  if (Date.now() > room.expiresAt) {
    deleteRoom(roomId);
    return null;
  }

  return room;
}

export function joinRoom(roomId, receiver) {
  const room = getRoom(roomId);
  if (!room) {
    return { success: false, error: "ROOM_NOT_FOUND" };
  }
  if (room.receiver) {
    return { success: false, error: "ROOM_FULL" };
  }

  if (room.sender.readyState !== 1) {
    deleteRoom(roomId);
    return { success: false, error: "SENDER_DISCONNECTED" };
  }

  room.receiver = receiver;
  return { success: true, room };
}

export function deleteRoom(roomId) {
  rooms.delete(roomId);
}


export function removeSocket(socket) {
  for (const [roomId, room] of rooms.entries()) {
    if (room.sender === socket || room.receiver === socket) {
      const other =
        room.sender === socket ? room.receiver : room.sender;

      if (other?.readyState === 1) {
        other.roomId = null;

        other.send(JSON.stringify({
          type: "peer-disconnected",
        }));
      }

      socket.roomId = null;
      deleteRoom(roomId);
    }
  }
}


export function expireRooms() {
  const now = Date.now();

  for (const [roomId, room] of rooms.entries()) {
    if (now > room.expiresAt) {
      for (const peer of [room.sender, room.receiver]) {
        if (peer?.readyState === 1) {
          peer.send(JSON.stringify({
            type: "room-expired",
          }));

          peer.close(1000, "Room expired");
        }
      }

      deleteRoom(roomId);
    }
  }
}

export function roomIds() {
  return [...rooms.keys()];
}