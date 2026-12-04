import React, { useEffect, useState } from 'react';
import { onRequest } from '../api.js';

/**
 * Compact status bar & expandable drawer of every node round-trip the app has
 * made, with latency and response size. Collapsed by default so the data panes
 * get maximum vertical room while keeping telemetry 1-click accessible.
 */
export default function RequestLog() {
  const [entries, setEntries] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => onRequest((e) => setEntries((prev) => [e, ...prev].slice(0, 200))), []);

  const totalBytes = entries.reduce((a, e) => a + (e.bytes || 0), 0);
  const errorCount = entries.filter((e) => !e.ok).length;
  const latest = entries[0] ?? null;

  return (
    <div className="log" style={open ? undefined : { maxHeight: 'none' }}>
      <div className="log-head" onClick={() => setOpen(!open)}>
        <span className="log-title">{open ? '▾' : '▸'} Node requests</span>
        <span className="log-pill">
          {entries.length} {entries.length === 1 ? 'call' : 'calls'}
        </span>
        {totalBytes > 0 && <span className="log-pill">{fmtBytes(totalBytes)}</span>}
        {errorCount > 0 && (
          <span className="log-pill err-pill">
            {errorCount} {errorCount === 1 ? 'error' : 'errors'}
          </span>
        )}
        {!open && latest && (
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            latest: {latest.label} ({latest.nodeMs != null ? `${latest.nodeMs}ms` : `${latest.clientMs}ms`})
          </span>
        )}
        <span style={{ flex: 1 }} />
        {entries.length > 0 && (
          <button
            type="button"
            className="btn-icon"
            onClick={(e) => {
              e.stopPropagation();
              setEntries([]);
            }}
          >
            clear
          </button>
        )}
      </div>
      {open && (
        <div className="log-body">
          {entries.length === 0 && <div className="log-line">no requests yet</div>}
          {entries.map((e) => (
            <div key={e.id} className={`log-line${e.ok ? '' : ' bad'}`}>
              <span className="lbl">{e.label}</span>
              <span className="ms">{e.nodeMs != null ? `${e.nodeMs}ms` : `${e.clientMs}ms`}</span>
              <span className="by">{e.bytes != null ? fmtBytes(e.bytes) : ''}</span>
              <span>{e.error || ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function fmtBytes(n) {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
