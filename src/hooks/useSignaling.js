import { useCallback, useEffect, useRef, useState } from "react";
const SIGNAL_URL =
  import.meta.env.VITE_SIGNAL_URL || "ws://localhost:3001";

export function useSignaling() {
  const socketRef = useRef(null);
  const listenersRef = useRef(new Set());

  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");

  const connect = useCallback(() => {
    return new Promise((resolve, reject) => {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }

      const socket = new WebSocket(SIGNAL_URL);
      socketRef.current = socket;

      socket.onopen = () => {
        setConnected(true);
        setError("");
        resolve();
      };

      socket.onmessage = (event) => {
        let message;

        try {
          message = JSON.parse(event.data);
        } catch {
          setError("Received an invalid server message.");
          return;
        }

        listenersRef.current.forEach((listener) => {
          listener(message);
        });
      };

      socket.onerror = () => {
        setError("Could not connect to the signaling server.");
        reject(new Error("Signaling connection failed."));
      };

      socket.onclose = () => {
        setConnected(false);
      };
    });
  }, []);

  const send = useCallback((message) => {
    const socket = socketRef.current;

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("Signaling server is not connected.");
    }

    socket.send(JSON.stringify(message));
  }, []);

  const subscribe = useCallback((listener) => {
    listenersRef.current.add(listener);

    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const disconnect = useCallback(() => {
    const socket = socketRef.current;

    if (socket) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({
          type: "leave-room",
        }));
      }

      socket.close();
      socketRef.current = null;
    }

    setConnected(false);
  }, []);

  useEffect(() => {
    return () => {
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, []);

  return {
    connected,
    error,
    connect,
    send,
    subscribe,
    disconnect,
  };
}
