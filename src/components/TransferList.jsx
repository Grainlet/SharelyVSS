import { ArrowDown, ArrowUp, Download, X } from 'lucide-react';
import { Button } from './Layout.jsx';
import { fileExtension, formatBytes, formatSpeed } from '../lib/format.js';

const TERMINAL = new Set(['complete', 'failed', 'cancelled']);

function describe(t) {
  const out = t.direction === 'out';
  const pct = t.size > 0 ? Math.floor((t.transferred / t.size) * 100) : t.status === 'active' ? 0 : 100;
  switch (t.status) {
    case 'queued':
      return { label: 'Waiting in queue', tone: '' };
    case 'active':
      if (out && t.transferred >= t.size && t.size > 0) return { label: 'Finishing…', tone: '' };
      return { label: `${out ? 'Sending' : 'Receiving'} · ${pct}%`, tone: '' };
    case 'complete':
      return { label: out ? 'Sent' : 'Received', tone: 'is-ok' };
    case 'cancelled':
      return { label: t.note || 'Cancelled', tone: 'is-bad' };
    case 'failed':
      return { label: t.error ? `Failed · ${t.error}` : 'Failed', tone: 'is-bad' };
    default:
      return { label: '', tone: '' };
  }
}

function Row({ t, onCancel, onRemove }) {
  const { label, tone } = describe(t);
  const finished = TERMINAL.has(t.status);
  const progress = t.size > 0 ? Math.min(1, t.transferred / t.size) : t.status === 'complete' ? 1 : 0;
  const Icon = t.direction === 'out' ? ArrowUp : ArrowDown;
  const ext = fileExtension(t.name);

  return (
    <li className="item item--enter">
      <span className="item__icon" aria-hidden="true">
        <Icon size={18} strokeWidth={2} />
      </span>
      <div className="item__body">
        <p className="item__name" title={t.name}>
          {t.name}
        </p>
        <p className="item__meta">
          <span className={tone}>{label}</span>
          {ext ? <span>{ext}</span> : null}
          <span>{formatBytes(t.size)}</span>
          {t.status === 'active' && t.speed > 0 ? <span>{formatSpeed(t.speed)}</span> : null}
        </p>
      </div>
      <div className="item__actions">
        {t.direction === 'in' && t.status === 'complete' && t.url ? (
          <a className="btn btn--primary btn--sm" href={t.url} download={t.name}>
            <Download size={14} strokeWidth={2} aria-hidden="true" />
            <span>Download</span>
          </a>
        ) : null}
        {!finished ? (
          <button type="button" className="icon-btn" onClick={() => onCancel(t.id)} aria-label={`Cancel ${t.name}`} title="Cancel">
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="icon-btn" onClick={() => onRemove(t.id)} aria-label={`Remove ${t.name} from the list`} title="Remove from list">
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>
      {t.status !== 'cancelled' || t.transferred > 0 ? (
        <div
          className={`item__bar bar bar--${t.status}`}
          role="progressbar"
          aria-label={`${t.name} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div className="bar__fill" style={{ transform: `scaleX(${progress})` }} />
        </div>
      ) : null}
    </li>
  );
}

export default function TransferList({ transfers, onCancel, onRemove, onClearFinished }) {
  const ordered = [...transfers].sort((a, b) => b.addedAt - a.addedAt);
  const anyFinished = transfers.some((t) => TERMINAL.has(t.status));

  return (
    <section className="panel" aria-labelledby="transfers-heading">
      <div className="panel__head">
        <h2 className="panel__title" id="transfers-heading">
          Transfers
          {transfers.length ? <span className="panel__count">{transfers.length}</span> : null}
        </h2>
        {anyFinished ? (
          <Button variant="quiet" size="sm" onClick={onClearFinished}>
            Clear finished
          </Button>
        ) : null}
      </div>

      {ordered.length ? (
        <ul className="items">
          {ordered.map((t) => (
            <Row key={t.id} t={t} onCancel={onCancel} onRemove={onRemove} />
          ))}
        </ul>
      ) : (
        <div className="empty">
          <strong>Nothing yet</strong>
          <span>Files you send, and files that arrive, show up here.</span>
        </div>
      )}
    </section>
  );
}