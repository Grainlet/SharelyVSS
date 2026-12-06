export function Wordmark() {
  return (
    <span className="wordmark">
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="5" cy="10" r="3" fill="currentColor" />
        <circle cx="15" cy="10" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8.4 10h3.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      SharelyVSS
    </span>
  );
}

export function Header({ children }) {
  return (
    <header className="header">
      <div className="container header__inner">
        <Wordmark />
        {children ? <div className="header__actions">{children}</div> : null}
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__inner">
        <p>Files go browser to browser, encrypted in transit by WebRTC. The server only helps you find each other.</p>
        <span className="footer__jp" lang="ja">
          直接共有
        </span>
      </div>
    </footer>
  );
}

export function Button({ variant = 'secondary', size, block, loading, className = '', children, ...rest }) {
  const cls = ['btn', `btn--${variant}`, size && `btn--${size}`, block && 'btn--block', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} aria-busy={loading || undefined} disabled={rest.disabled || loading} {...rest}>
      {loading ? <span className="btn__spinner" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Notice({ tone = 'info', title, message, children }) {
  return (
    <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <strong>{title}</strong>
      {message ? <span>{message}</span> : null}
      {children ? <div className="notice__actions">{children}</div> : null}
    </div>
  );
}

const STATUS = {
  creating: ['Creating room', 'pending'],
  joining: ['Joining room', 'pending'],
  waiting: ['Waiting for someone to join', 'pending'],
  connecting: ['Connecting', 'pending'],
  connected: ['Connected', 'ok'],
  reconnecting: ['Reconnecting', 'pending'],
  disconnected: ['Disconnected', 'bad'],
  failed: ['Connection failed', 'bad'],
};

export function StatusIndicator({ phase }) {
  const [label, tone] = STATUS[phase] || ['', 'pending'];
  return (
    <span className={`status status--${tone}`} role="status" aria-live="polite">
      <span className="status__dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function statusLabel(phase) {
  return STATUS[phase]?.[0] ?? '';
}
