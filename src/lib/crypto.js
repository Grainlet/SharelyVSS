const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
function toBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = base64.padEnd(
    Math.ceil(base64.length / 4) * 4,
    "="
  );

  const binary = atob(padded);
  const bytes = Uint8Array.from(
    binary,
    (character) => character.charCodeAt(0)
  );

  return bytes.buffer;
}

function encodeText(value) {
  return new TextEncoder().encode(value);
}

async function sha256(value) {
  return crypto.subtle.digest("SHA-256", value);
}

export async function createEphemeralKeyPair() {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "ECDH",
      namedCurve: "P-256",
    },
    true,
    ["deriveBits"]
  );

  const publicKey = await crypto.subtle.exportKey(
    "raw",
    keyPair.publicKey
  );

  return {
    privateKey: keyPair.privateKey,
    publicKey: toBase64Url(publicKey),
  };
}

export async function derivePairingMaterial({
  privateKey,
  peerPublicKey,
  roomId,
  ownPublicKey,
}) {
  const importedPeerKey = await crypto.subtle.importKey(
    "raw",
    fromBase64Url(peerPublicKey),
    {
      name: "ECDH",
      namedCurve: "P-256",
    },
    false,
    []
  );

  const sharedBits = await crypto.subtle.deriveBits(
    {
      name: "ECDH",
      public: importedPeerKey,
    },
    privateKey,
    256
  );

  const publicKeys = [ownPublicKey, peerPublicKey].sort();

  const transcript = [
    "SharelyVSS-v1",
    roomId,
    publicKeys[0],
    publicKeys[1],
  ].join("|");

  const salt = await sha256(encodeText(transcript));

  const sharedKey = await crypto.subtle.importKey(
    "raw",
    sharedBits,
    "HKDF",
    false,
    ["deriveBits"]
  );

  const material = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: encodeText("SharelyVSS pairing verification v1"),
    },
    sharedKey,
    512
  );

  const bytes = new Uint8Array(material);
  const code = Array.from(bytes.slice(0, 4))
    .map((byte) => ALPHABET[byte % ALPHABET.length])
    .join("");

  const proofKey = await crypto.subtle.importKey(
    "raw",
    bytes.slice(16, 48),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign", "verify"]
  );

  return {
    code,
    proofKey,
    transcript,
  };
}

export async function createPeerProof(proofKey, role) {
  const message = encodeText(
    `SharelyVSS-confirm-v1|${role}`
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    proofKey,
    message
  );

  return toBase64Url(signature);
}

export async function verifyPeerProof(
  proofKey,
  role,
  signature
) {
  const message = encodeText(
    `SharelyVSS-confirm-v1|${role}`
  );

  return crypto.subtle.verify(
    "HMAC",
    proofKey,
    fromBase64Url(signature),
    message
  );
}
