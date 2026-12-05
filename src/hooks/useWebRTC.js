import { useCallback, useEffect, useRef, useState } from "react";
import {
  createEphemeralKeyPair,
  derivePairingMaterial,
  createPeerProof,
  verifyPeerProof,
} from "../lib/crypto";

const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
];

export function useWebRTC(signaling) {
  const peerRef = useRef(null);
  const channelRef = useRef(null);
  const keysRef = useRef(null);
  const materialRef = useRef(null);
  const roomRef = useRef(null);
  const roleRef = useRef(null);
  const pendingIceRef = useRef([]);
  const readyRef = useRef(false);

  const [status, setStatus] = useState("idle");
  const [verificationCode, setVerificationCode] = useState("");
  const [verified, setVerified] = useState(false);
  const [dataChannelOpen, setDataChannelOpen] = useState(false);
  const [error, setError] = useState("");

  const cleanup = useCallback(() => {
    readyRef.current = false;
    channelRef.current?.close();
    peerRef.current?.close();

    channelRef.current = null;
    peerRef.current = null;
    keysRef.current = null;
    materialRef.current = null;
    pendingIceRef.current = [];

    setVerificationCode("");
    setVerified(false);
    setDataChannelOpen(false);
    setStatus("idle");
  }, []);

  const sendSignal = useCallback((message) => {
    signaling.send(message);
  }, [signaling]);

  const sendChannel = useCallback((message) => {
    const channel = channelRef.current;

    if (!channel || channel.readyState !== "open") {
      throw new Error("Peer connection is not ready.");
    }

    channel.send(JSON.stringify(message));
  }, []);

  const setupChannel = useCallback((channel) => {
    channelRef.current = channel;

    channel.onopen = () => {
      setDataChannelOpen(true);
      setStatus("connected");
    };

    channel.onclose = () => {
      setDataChannelOpen(false);
      setVerified(false);
      readyRef.current = false;
      setStatus("disconnected");
    };

    channel.onerror = () => {
      setError("Peer connection encountered an error.");
    };

    channel.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data);
        const material = materialRef.current;

        if (!material) return;

        if (message.type === "receiver-proof") {
          if (roleRef.current !== "sender") return;

          const valid = await verifyPeerProof(
            material.proofKey,
            "receiver",
            message.proof
          );

          if (!valid) {
            setError("Receiver verification failed.");
            return;
          }

          const proof = await createPeerProof(
            material.proofKey,
            "sender"
          );

          sendChannel({
            type: "sender-proof",
            proof,
          });

          readyRef.current = true;
          setVerified(true);
          setStatus("verified");
        }

        if (message.type === "sender-proof") {
          if (roleRef.current !== "receiver") return;

          const valid = await verifyPeerProof(
            material.proofKey,
            "sender",
            message.proof
          );

          if (!valid) {
            setError("Sender verification failed.");
            return;
          }

          readyRef.current = true;
          setVerified(true);
          setStatus("verified");
        }
      } catch {
        setError("Invalid peer confirmation message.");
      }
    };
  }, [sendChannel]);

  const createPeer = useCallback((role) => {
    const peer = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
    });

    peerRef.current = peer;
    roleRef.current = role;

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({
          type: "ice-candidate",
          candidate: event.candidate,
        });
      }
    };

    peer.onconnectionstatechange = () => {
      if (
        ["failed", "disconnected", "closed"].includes(
          peer.connectionState
        )
      ) {
        setVerified(false);
        readyRef.current = false;
        setStatus("disconnected");
      }
    };

    if (role === "sender") {
      const channel = peer.createDataChannel("sharely-transfer", {
        ordered: true,
      });

      setupChannel(channel);
    } else {
      peer.ondatachannel = (event) => {
        setupChannel(event.channel);
      };
    }

    return peer;
  }, [sendSignal, setupChannel]);

  const exchangeKeys = useCallback(async (peerPublicKey) => {
    const material = await derivePairingMaterial({
      privateKey: keysRef.current.privateKey,
      ownPublicKey: keysRef.current.publicKey,
      peerPublicKey,
      roomId: roomRef.current,
    });

    materialRef.current = material;
    setVerificationCode(material.code);
  }, []);

  const createSession = useCallback(async (roomId) => {
    cleanup();

    roomRef.current = roomId;
    roleRef.current = "sender";

    keysRef.current = await createEphemeralKeyPair();

    const peer = createPeer("sender");


    const unsubscribe = signaling.subscribe(async (message) => {
      try {
        if (message.type === "peer-joined") {
          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);

          sendSignal({
            type: "offer",
            description: peer.localDescription,
          });
        }

        if (message.type === "public-key") {
          await exchangeKeys(message.publicKey);
        }

        if (message.type === "answer") {
          await peer.setRemoteDescription(message.description);


  for (const candidate of pendingIceRef.current) {
    await peer.addIceCandidate(candidate);
  }

  pendingIceRef.current = [];
        }

        if (message.type === "ice-candidate") {
          if (peer.remoteDescription) {
            await peer.addIceCandidate(message.candidate);
          } else {
            pendingIceRef.current.push(message.candidate);
          }
        }

        if (message.type === "peer-disconnected") {
          cleanup();
          setError("The receiver disconnected.");
        }
      } catch {
        setError("Could not establish the peer connection.");
      }
    });

    peer.ontrack = () => {};

    return unsubscribe;
  }, [
    cleanup,
    createPeer,
    exchangeKeys,
    sendSignal,
    signaling,
  ]);

  const joinSession = useCallback(async (roomId) => {
    cleanup();

    roomRef.current = roomId;
    roleRef.current = "receiver";

    keysRef.current = await createEphemeralKeyPair();

    const peer = createPeer("receiver");

    const unsubscribe = signaling.subscribe(async (message) => {
      try {
        if (message.type === "offer") {
          await peer.setRemoteDescription(message.description);

          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);

          sendSignal({
            type: "answer",
            description: peer.localDescription,
          });

          for (const candidate of pendingIceRef.current) {
            await peer.addIceCandidate(candidate);
          }

          pendingIceRef.current = [];
        }

        if (message.type === "public-key") {
          await exchangeKeys(message.publicKey);

          sendSignal({
            type: "public-key",
            publicKey: keysRef.current.publicKey,
          });
        }

        if (message.type === "ice-candidate") {
          if (peer.remoteDescription) {
            await peer.addIceCandidate(message.candidate);
          } else {
            pendingIceRef.current.push(message.candidate);
          }
        }

        if (message.type === "peer-disconnected") {
          cleanup();
          setError("The sender disconnected.");
        }
      } catch {
        setError("Could not establish the peer connection.");
      }
    });

    sendSignal({
      type: "public-key",
      publicKey: keysRef.current.publicKey,
    });

    return unsubscribe;
  }, [
    cleanup,
    createPeer,
    exchangeKeys,
    sendSignal,
    signaling,
  ]);

  const confirmCode = useCallback(async (enteredCode) => {
    const material = materialRef.current;

    if (!material || !channelRef.current ||
        channelRef.current.readyState !== "open") {
      throw new Error("Peer connection is not ready.");
    }

    if (roleRef.current !== "receiver") {
      throw new Error("Only the receiver can enter the code.");
    }

    if (
      enteredCode.trim().toUpperCase() !== material.code
    ) {
      throw new Error("The verification code does not match.");
    }

    const proof = await createPeerProof(
      material.proofKey,
      "receiver"
    );

    sendChannel({
      type: "receiver-proof",
      proof,
    });

    setStatus("confirming");
  }, [sendChannel]);

  const isReady = useCallback(() => readyRef.current, []);

  useEffect(() => {
    return () => {
      channelRef.current?.close();
      peerRef.current?.close();
    };
  }, []);

  return {
    status,
    verificationCode,
    verified,
    dataChannelOpen,
    error,
    createSession,
    joinSession,
    confirmCode,
    cleanup,
    isReady,
  };
}
