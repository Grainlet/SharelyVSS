import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { Button } from './Layout.jsx';
import { fileExtension, formatBytes } from '../lib/format.js';

// Collect files from a drop synchronously, skipping directories.
function filesFromDrop(dataTransfer) {
  const files = [];
  let skippedFolders = 0;
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  if (items.length && typeof items[0].webkitGetAsEntry === 'function') {
    for (const item of items) {
      if (item.kind !== 'file') continue;
      const entry = item.webkitGetAsEntry();
      if (entry?.isDirectory) {
        skippedFolders += 1;
        continue;
      }
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  } else {
    files.push(...Array.from(dataTransfer.files));
  }
  return { files, skippedFolders };
}

export default function SendPanel({ enabled, staged, stageNote, onStage, onUnstage, onSend }) {
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const totalBytes = staged.reduce((sum, f) => sum + f.size, 0);

  function onDrop(e) {
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    if (!enabled) return;
    const { files, skippedFolders } = filesFromDrop(e.dataTransfer);
    if (files.length || skippedFolders) onStage(files, { skippedFolders });
  }

  function onPick(e) {
    const files = Array.from(e.target.files || []);
    if (files.length) onStage(files);
    e.target.value = ''; // allow choosing the same file again
  }

  return (
    <section className="panel" aria-labelledby="send-heading">
      <div className="panel__head">
        <h2 className="panel__title" id="send-heading">
          Send
        </h2>
      </div>

      <div
        className={`drop ${over ? 'drop--over' : ''} ${enabled ? '' : 'drop--disabled'}`}
        onDragEnter={(e) => {
          e.preventDefault();
          depth.current += 1;
          setOver(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setOver(false);
        }}
        onDrop={onDrop}
      >
        <input ref={inputRef} type="file" multiple hidden onChange={onPick} tabIndex={-1} />
        <span className="drop__icon" aria-hidden="true">
          <Upload size={20} strokeWidth={1.8} />
        </span>
        <p className="drop__title">{over ? 'Release to add files' : 'Drop files here'}</p>
        <p className="drop__hint">They go straight to the other person.</p>
        <Button variant="secondary" size="sm" disabled={!enabled} onClick={() => inputRef.current?.click()}>
          Choose files
        </Button>
      </div>

      {stageNote ? <p className="panel__note">{stageNote}</p> : null}

      {staged.length ? (
        <>
          <ul className="items" aria-label="Files ready to send">
            {staged.map((f) => (
              <li className="item" key={f.id}>
                <span className="item__icon item__icon--ext" aria-hidden="true">
                  {fileExtension(f.name) || 'FILE'}
                </span>
                <div className="item__body">
                  <p className="item__name" title={f.name}>
                    {f.name}
                  </p>
                  <p className="item__meta">
                    <span>{formatBytes(f.size)}</span>
                  </p>
                </div>
                <div className="item__actions">
                  <button type="button" className="icon-btn" onClick={() => onUnstage(f.id)} aria-label={`Remove ${f.name}`}>
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <Button className="panel__send" variant="primary" block disabled={!enabled} onClick={onSend}>
            {`Send ${staged.length === 1 ? '1 file' : `${staged.length} files`} · ${formatBytes(totalBytes)}`}
          </Button>
        </>
      ) : null}
    </section>
  );
}