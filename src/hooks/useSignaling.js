import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const SIGNAL_URL =
  import.meta.env.VITE_SIGNAL_URL ||
  (import.meta.env.DEV
    ? "ws://localhost:8787/ws"
    : "");

export function useSignaling() {
  const socketRef = useRef(null);
  const listenersRef = useRef(new Set());
  const connectPromiseRef = useRef(null);

  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");

  const connect = useCallback(() => {
    if (!SIGNAL_URL) {
      const message = "Signaling server URL is not configured.";
      setError(message);
      return Promise.reject(new Error(message));
    }

    if (socketRef.current?.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }

    if (connectPromiseRef.current) {
      return connectPromiseRef.current;
    }

    const promise = new Promise((resolve, reject) => {
      let settled = false;

      const socket = new WebSocket(SIGNAL_URL);
      socketRef.current = socket;

      socket.onopen = () => {
        settled = true;
        connectPromiseRef.current = null;

        setConnected(true);
        setError("");

        console.info("[SharelyVSS] Signaling connected");
        resolve();
      };

      socket.onmessage = (event) => {
        let message;

        try {
          message = JSON.parse(event.data);
        } catch {
          setError("Received an invalid server message.");
          console.error("[SharelyVSS] Invalid server message");
          return;
        }

        listenersRef.current.forEach((listener) => {
          listener(message);
        });
      };

      socket.onerror = (event) => {
        console.error(
          "[SharelyVSS] WebSocket error:",
          event
        );

        setError("Could not connect to the signaling server.");

        if (!settled) {
          settled = true;
          connectPromiseRef.current = null;

          reject(new Error("Signaling connection failed."));
        }
      };

      socket.onclose = (event) => {
        console.warn("[SharelyVSS] WebSocket closed:", {
          code: event.code,
          reason: event.reason,
          wasClean: event.wasClean,
        });

        setConnected(false);

        if (!settled) {
          settled = true;
          connectPromiseRef.current = null;

          reject(new Error(
            `Signaling connection closed (${event.code}): ${event.reason || "No reason provided"}`
          ));
        }

        if (socketRef.current === socket) {
          socketRef.current = null;
        }
      };
    });

    connectPromiseRef.current = promise;
    return promise;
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
        try {
          socket.send(JSON.stringify({
            type: "leave-room",
          }));
        } catch {
          // Socket may already be closing.
        }
      }

      socket.close();
      socketRef.current = null;
    }

    connectPromiseRef.current = null;
    setConnected(false);
  }, []);

  useEffect(() => {
    return () => {
      const socket = socketRef.current;

      if (socket) {
        socket.close();
        socketRef.current = null;
      }

      connectPromiseRef.current = null;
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
