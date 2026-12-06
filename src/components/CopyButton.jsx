import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from './Layout.jsx';
import { copyText } from '../lib/format.js';

export default function CopyButton({ text, label, copiedLabel = 'Copied', variant = 'secondary', size, className }) {
  const [state, setState] = useState('idle'); // idle | copied | failed
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function onClick() {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 1800);
  }

  const Icon = state === 'copied' ? Check : Copy;
  return (
    <>
      <Button variant={variant} size={size} className={className} onClick={onClick}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
          <Icon size={15} strokeWidth={2} aria-hidden="true" />
          {state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy failed' : label}
        </span>
      </Button>
      <span className="sr-only" role="status" aria-live="polite">
        {state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy failed. Select the text and copy it manually.' : ''}
      </span>
    </>
  );
}
