import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from './Layout.jsx';
import { fileExtension, formatBytes } from '../lib/format.js';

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
    e.target.value = ''; 
  }

  return (
    <section aria-labelledby="send-heading">
      <div className="section__head">
        <h2 className="section__title" id="send-heading">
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
        <p className="drop__title">{over ? 'Release to add files' : 'Drop files here'}</p>
        <p className="drop__hint">Any file type and size. They go straight to the other person.</p>
        <div className="drop__actions">
          <Button variant="secondary" disabled={!enabled} onClick={() => inputRef.current?.click()}>
            Choose files
          </Button>
        </div>
      </div>

      {stageNote ? <p className="staged__note">{stageNote}</p> : null}

      {staged.length ? (
        <div className="staged">
          <ul className="rows" aria-label="Files ready to send">
            {staged.map((f) => (
              <li className="row" key={f.id}>
                <span className="row__icon" aria-hidden="true" />
                <div className="row__body">
                  <p className="row__name" title={f.name}>
                    {f.name}
                  </p>
                  <p className="row__meta">
                    {fileExtension(f.name) ? <span>{fileExtension(f.name)}</span> : null}
                    <span>{formatBytes(f.size)}</span>
                  </p>
                </div>
                <div className="row__actions">
                  <button type="button" className="icon-btn" onClick={() => onUnstage(f.id)} aria-label={`Remove ${f.name}`}>
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <Button className="staged__send" variant="primary" block disabled={!enabled} onClick={onSend}>
            {`Send ${staged.length === 1 ? '1 file' : `${staged.length} files`} · ${formatBytes(totalBytes)}`}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
