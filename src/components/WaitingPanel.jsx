import { useEffect, useState } from 'react';
import { Share2 } from 'lucide-react';
import { Button, Notice, StatusIndicator } from './Layout.jsx';
import CopyButton from './CopyButton.jsx';
import { displayCode, formatCountdown } from '../lib/format.js';

function useCountdown(expiresAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);
  return expiresAt ? Math.max(0, expiresAt - now) : null;
}

export function inviteUrl(roomId) {
  return `${location.origin}/?room=${roomId}`;
}

export default function WaitingPanel({ roomId, expiresAt, notice }) {
  const remaining = useCountdown(expiresAt);
  const url = inviteUrl(roomId);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function share() {
    try {
      await navigator.share({ title: 'SharelyVSS', text: 'Join my room to receive files.', url });
    } catch {
      /* dismissed */
    }
  }

  return (
    <section className="waiting" aria-labelledby="room-code-heading">
      <StatusIndicator phase="waiting" />
      <div>
        <h1 className="sr-only" id="room-code-heading">
          Room code
        </h1>
        <p className="code" aria-label={`Room code ${roomId.split('').join(' ')}`}>
          {displayCode(roomId)}
        </p>
      </div>
      <p className="waiting__lede">Send this code or link to the person you’re sharing with. You’ll connect as soon as they join.</p>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <div className="linkbox">
        <div className="linkbox__url" title={url}>
          <span>{url.replace(/^https?:\/\//, '')}</span>
        </div>
        <CopyButton text={url} label="Copy link" copiedLabel="Link copied" />
      </div>

      <div className="waiting__actions">
        <CopyButton text={roomId} label="Copy code" copiedLabel="Code copied" />
        {canShare ? (
          <Button onClick={share}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <Share2 size={15} strokeWidth={2} aria-hidden="true" />
              Share…
            </span>
          </Button>
        ) : null}
        {remaining !== null ? (
          <span className="waiting__meta">Room expires in {formatCountdown(remaining)}</span>
        ) : null}
      </div>
    </section>
  );
}
