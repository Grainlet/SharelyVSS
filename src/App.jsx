
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ShieldCheck, Zap } from "lucide-react";
import { useSignaling } from "./hooks/useSignaling";
import { useWebRTC } from "./hooks/useWebRTC";
import {
  SenderPairing,
  ReceiverPairing,
} from "./components/PairingScreen";

import "./styles/global.css";
import "./styles/header.css";
import "./styles/transfer.css";
import "./styles/workflow.css";

function Header() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="/">
          <span className="brand-mark">S</span>
          <span className="brand-name">SharelyVSS</span>
        </a>

        <nav className="header-right">
          <span className="connection-label">
            <span className="status-dot" />
            Private sharing
          </span>

          <a
            className="github-link"
            href="https://github.com/Grainlet"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
            <ArrowUpRight size={15} />
          </a>
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <span className="footer-brand">
          SharelyVSS
        </span>

        <span className="footer-note">
          Direct connections. Private transfers.
        </span>

        <span className="footer-copyright">
          Built by Grainlet
        </span>
      </div>
    </footer>
  );
}

function App() {
  const signaling = useSignaling();
  const rtc = useWebRTC(signaling);

  const [screen, setScreen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get("join");

    return room && /^[a-f0-9]{32}$/.test(room)
      ? "receive"
      : "home";
  });

  const [roomId, setRoomId] = useState("");
  const [appError, setAppError] = useState("");

  const subscriptionRef = useRef(null);

  useEffect(() => {
    return () => {
      subscriptionRef.current?.();
      rtc.cleanup();
      signaling.disconnect();
    };
  }, []);

  async function startSending() {
    try {
      setAppError("");
      setScreen("sender");

      await signaling.connect();

      subscriptionRef.current?.();

      subscriptionRef.current = signaling.subscribe(
        async (message) => {
          if (message.type === "room-created") {
            setRoomId(message.roomId);

            try {
              await rtc.createSession(message.roomId);
            } catch {
              setAppError(
                "Could not initialize the peer connection."
              );
            }
          }

          if (message.type === "error") {
            setAppError(message.code);
          }
        }
      );

      signaling.send({ type: "create-room" });
    } catch (error) {
      setAppError(error.message);
    }
  }

  async function startReceiving(joinedRoomId) {
    try {
      setAppError("");
      setRoomId(joinedRoomId);

      await signaling.connect();

      subscriptionRef.current?.();

      subscriptionRef.current = signaling.subscribe(
        async (message) => {
          if (message.type === "room-joined") {
            try {
              await rtc.joinSession(joinedRoomId);
            } catch {
              setAppError(
                "Could not join the peer connection."
              );
            }
          }

          if (message.type === "error") {
            setAppError(message.code);
          }
        }
      );

      signaling.send({
        type: "join-room",
        roomId: joinedRoomId,
      });
    } catch (error) {
      setAppError(error.message);
    }
  }

  function goHome() {
    subscriptionRef.current?.();
    subscriptionRef.current = null;

    rtc.cleanup();
    signaling.disconnect();

    setRoomId("");
    setAppError("");
    setScreen("home");

    window.history.replaceState({}, "", "/");
  }

  return (
    <div className="app-shell">
      <Header />

      <main className="main-content">
        {screen === "home" && (
          <section className="hero">
            <div className="hero-copy">
              <h1>
                Your files.
                <br />
                <span>Directly delivered.</span>
              </h1>

              <p className="hero-description">
                Send files from one device to another.
                <br />
                No uploads, no accounts. Just a direct connection.
              </p>
            </div>

            <div className="transfer-panel">
              <div className="panel-heading">
                <h2>What would you like to do?</h2>
              </div>

              <div className="action-grid">
                <button
                  className="action-card"
                  onClick={startSending}
                >
                  <span className="action-icon">↑</span>
                  <span className="action-title">Send files</span>
                  <span className="action-description">
                    Share files from this device
                  </span>
                  <ArrowUpRight
                    className="action-arrow"
                    size={18}
                  />
                </button>

                <button
                  className="action-card"
                  onClick={() => {
                    setAppError("");
                    setScreen("receive");
                  }}
                >
                  <span className="action-icon">↓</span>
                  <span className="action-title">Receive files</span>
                  <span className="action-description">
                    Connect and receive files
                  </span>
                  <ArrowUpRight
                    className="action-arrow"
                    size={18}
                  />
                </button>
              </div>

              <div className="panel-footer">
                <span>
                  <ShieldCheck size={15} />
                  Encrypted connection
                </span>

                <span>
                  <Zap size={15} />
                  Peer-to-peer transfer
                </span>
              </div>
            </div>
          </section>
        )}

        {screen === "sender" && (
          <SenderPairing
            roomId={roomId}
            verificationCode={rtc.verificationCode}
            status={rtc.status}
            onBack={goHome}
          />
        )}

        {screen === "receive" && (
          <ReceiverPairing
            onJoin={startReceiving}
            onConfirm={rtc.confirmCode}
            status={rtc.status}
            verificationReady={
              rtc.dataChannelOpen &&
              Boolean(rtc.verificationCode)
            }
            error={appError || rtc.error || signaling.error}
            onBack={goHome}
          />
        )}

        {appError && (
          <p className="error-message">{appError}</p>
        )}
      </main>

      <Footer />
    </div>
  );
}

export default App;
