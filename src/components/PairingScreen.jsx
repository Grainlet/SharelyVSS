import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Html5QrcodeScanner } from "html5-qrcode";
import {
  ArrowLeft,
  Check,
  Copy,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";

export function SenderPairing({
  roomId,
  verificationCode,
  status,
  onBack,
}) {
  const [copied, setCopied] = useState(false);

  const pairingUrl = `${window.location.origin}/?join=${roomId}`;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(verificationCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="workflow">
      <button className="secondary-button" onClick={onBack}>
        <ArrowLeft size={16} />
        Back
      </button>

      <div className="workflow-header">
        <h1>Connect a device.</h1>
        <p>Scan this QR code with the receiving device.</p>
      </div>

      <div className="workflow-panel pairing-layout">
        <div className="qr-container">
          <QRCodeSVG
            value={pairingUrl}
            size={180}
            level="M"
            includeMargin
          />
        </div>

        <div className="pairing-divider" />

        <div className="verification-section">
          <h2>Verification code</h2>
          <p>Ask the receiver to enter this code.</p>

          <div className="verification-letters">
            {verificationCode
              ? verificationCode.split("").map((letter, index) => (
                  <span key={index}>{letter}</span>
                ))
              : <LoaderCircle className="spin" size={24} />}
          </div>

          <button
            className="secondary-button copy-code-button"
            onClick={copyCode}
            disabled={!verificationCode}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copied" : "Copy code"}
          </button>
        </div>

        <div className="pairing-status">
          {status === "verified" ? (
            <>
              <ShieldCheck size={17} />
              Connection verified
            </>
          ) : status === "connected" || status === "confirming" ? (
            <>
              <LoaderCircle className="spin" size={17} />
              Waiting for code confirmation
            </>
          ) : (
            <>
              <LoaderCircle className="spin" size={17} />
              Waiting for receiver
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export function ReceiverPairing({
  onJoin,
  onConfirm,
  status,
  verificationReady,
  error,
  onBack,
}) {
  const [roomId, setRoomId] = useState("");
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");

  useEffect(() => {
    if (!scanning) return;

    const scanner = new Html5QrcodeScanner(
      "sharely-qr-reader",
      {
        fps: 10,
        qrbox: { width: 210, height: 210 },
        aspectRatio: 1,
      },
      false
    );

    scanner.render(
      (decodedText) => {
        try {
          const url = new URL(decodedText);
          const scannedRoom = url.searchParams.get("join");

          if (
            scannedRoom &&
            /^[a-f0-9]{32}$/.test(scannedRoom)
          ) {
            setRoomId(scannedRoom);
            setScanning(false);
            scanner.clear().catch(() => {});
          } else {
            setScanError("This is not a valid SharelyVSS pairing QR.");
          }
        } catch {
          setScanError("Could not read the pairing QR code.");
        }
      },
      () => {}
    );

    return () => {
      scanner.clear().catch(() => {});
    };
  }, [scanning]);

  async function join() {
    if (!/^[a-f0-9]{32}$/.test(roomId)) {
      setScanError("Enter a valid pairing link or room ID.");
      return;
    }

    setScanError("");
    await onJoin(roomId);
  }

  async function confirm() {
    try {
      await onConfirm(code);
    } catch (err) {
      setScanError(err.message || "Verification failed.");
    }
  }

  return (
    <section className="workflow">
      <button className="secondary-button" onClick={onBack}>
        <ArrowLeft size={16} />
        Back
      </button>

      <div className="workflow-header">
        <h1>Join a device.</h1>
        <p>Scan the sender's QR code to establish a connection.</p>
      </div>

      <div className="workflow-panel">
        {!roomId ? (
          <>
            {scanning ? (
              <>
                <div id="sharely-qr-reader" />
                <button
                  className="secondary-button"
                  onClick={() => setScanning(false)}
                >
                  Cancel scanning
                </button>
              </>
            ) : (
              <button
                className="primary-button"
                onClick={() => {
                  setScanError("");
                  setScanning(true);
                }}
              >
                Scan QR code
              </button>
            )}

            <p className="receiver-or">or enter a room ID</p>

            <input
              className="pairing-input"
              value={roomId}
              onChange={(event) => setRoomId(event.target.value)}
              placeholder="Paste pairing room ID"
              autoComplete="off"
            />

            <button
              className="primary-button receiver-action"
              onClick={join}
              disabled={!roomId}
            >
              Connect
            </button>
          </>
        ) : (
          <>
            <h2>Verify this connection</h2>
            <p>Enter the four letters displayed on the sender's device.</p>

            <input
              className="verification-input"
              value={code}
              onChange={(event) =>
                setCode(
                  event.target.value
                    .toUpperCase()
                    .replace(/[^A-Z]/g, "")
                    .slice(0, 4)
                )
              }
              placeholder="ABCD"
              maxLength={4}
              autoComplete="off"
              disabled={!verificationReady || status === "confirming" || status === "verified"}
            />

            <button
              className="primary-button receiver-action"
              onClick={confirm}
              disabled={
                code.length !== 4 ||
                !verificationReady ||
                status === "confirming" ||
                status === "verified"
              }
            >
              {status === "confirming"
                ? "Confirming..."
                : status === "verified"
                  ? "Verified"
                  : "Confirm code"}
            </button>

            {status === "verified" && (
              <p className="success-message">
                <ShieldCheck size={16} />
                Connection verified. Ready to transfer.
              </p>
            )}
          </>
        )}

        {(scanError || error) && (
          <p className="error-message">{scanError || error}</p>
        )}

        <div className="pairing-status">
          {status === "verified" ? (
            <>
              <ShieldCheck size={17} />
              Connection verified
            </>
          ) : status === "connected" ? (
            <>
              <LoaderCircle className="spin" size={17} />
              Enter the sender's code
            </>
          ) : (
            <>
              <LoaderCircle className="spin" size={17} />
              {roomId ? "Connecting to sender..." : "Waiting to connect"}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
