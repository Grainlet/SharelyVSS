import { useEffect, useState } from 'react';
import { Share2 } from 'lucide-react';
import { Button, Notice } from './Layout.jsx';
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
    <section className="center" aria-labelledby="waiting-title">
      <div className="center__head">
        <h1 id="waiting-title">Waiting for someone to join</h1>
        <p>Send them the code or the link. You’ll connect the moment they join.</p>
      </div>

      <div className="panel">
        <div className="tile tile--code">
          <p className="code" aria-label={`Room code ${roomId.split('').join(' ')}`}>
            {displayCode(roomId)}
          </p>
          {remaining !== null ? <p className="tile__meta">Expires in {formatCountdown(remaining)}</p> : null}
        </div>

        <div className="linkrow">
          <div className="linkrow__url" title={url}>
            <span>{url.replace(/^https?:\/\//, '')}</span>
          </div>
          <CopyButton text={url} label="Copy link" copiedLabel="Link copied" variant="primary" size="sm" />
        </div>

        <div className="panel__actions">
          <CopyButton text={roomId} label="Copy code" copiedLabel="Code copied" />
          {canShare ? (
            <Button onClick={share}>
              <span className="btn__inline">
                <Share2 size={15} strokeWidth={2} aria-hidden="true" />
                Share
              </span>
            </Button>
          ) : null}
        </div>
      </div>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}
    </section>
  );
}