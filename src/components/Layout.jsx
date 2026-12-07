import { Github } from 'lucide-react';

export const GITHUB_URL = 'https://github.com/gokul/sharelyvss';

export function Wordmark() {
  return (
    <span className="wordmark">
      <svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true">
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
    <header className="nav" role="banner">
      <Wordmark />
      {children ? <div className="nav__right">{children}</div> : null}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot__inner">
        <p>Made by Gokul</p>
        <a className="foot__gh" href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="SharelyVSS on GitHub">
          <Github size={18} strokeWidth={1.8} aria-hidden="true" />
        </a>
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
      <span className="btn__label">{children}</span>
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
  waiting: ['Waiting', 'pending'],
  connecting: ['Connecting', 'pending'],
  connected: ['Connected', 'ok'],
  reconnecting: ['Reconnecting', 'pending'],
  disconnected: ['Disconnected', 'bad'],
  failed: ['Failed', 'bad'],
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