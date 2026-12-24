import React, { useEffect, useMemo, useState } from 'react';
import * as api from '../api.js';
import { short } from '../api.js';
import { useAsync } from '../useAsync.js';

function formatBytes(n) {
  if (typeof n !== 'number') return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function pretty(content) {
  if (content == null) return '—';
  if (typeof content !== 'string') return JSON.stringify(content, null, 2);
  const t = content.trim();
  if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
    try {
      return JSON.stringify(JSON.parse(t), null, 2);
    } catch {
      /* not JSON after all */
    }
  }
  return content;
}

function looksLikeMarkdown(value, fieldName) {
  if (typeof value !== 'string' || value.length < 12) return false;
  if (fieldName && fieldName.toLowerCase().includes('markdown')) return true;
  return /(^|\n)(#{1,4}\s+|-\s+|\*\s+|```)/.test(value);
}

/**
 * Safe inline Markdown formatting (bold `**…**` and inline `` `code` ``) built
 * strictly from React elements — never `dangerouslySetInnerHTML`.
 */
function renderInline(text) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function SafeMarkdown({ text }) {
  const blocks = useMemo(() => {
    const lines = text.split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (line.trimStart().startsWith('```')) {
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++; // skip closing fence
        out.push({ type: 'code', content: codeLines.join('\n') });
        continue;
      }
      const heading = line.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        out.push({ type: 'heading', level: heading[1].length, content: heading[2] });
        i++;
        continue;
      }
      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
          i++;
        }
        out.push({ type: 'list', items });
        continue;
      }
      if (!line.trim()) {
        i++;
        continue;
      }
      const para = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trimStart().startsWith('```') &&
        !/^(#{1,4})\s+/.test(lines[i]) &&
        !/^\s*[-*]\s+/.test(lines[i])
      ) {
        para.push(lines[i]);
        i++;
      }
      out.push({ type: 'para', content: para.join('\n') });
    }
    return out;
  }, [text]);

  return (
    <div className="field-markdown">
      {blocks.map((b, idx) => {
        if (b.type === 'code') {
          return (
            <pre key={idx}>
              <code>{b.content}</code>
            </pre>
          );
        }
        if (b.type === 'heading') {
          const Tag = `h${b.level}`;
          return <Tag key={idx}>{renderInline(b.content)}</Tag>;
        }
        if (b.type === 'list') {
          return (
            <ul key={idx}>
              {b.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} style={{ whiteSpace: 'pre-wrap' }}>
            {renderInline(b.content)}
          </p>
        );
      })}
    </div>
  );
}

function pathCandidate(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4096 || /[\n\r\0]/.test(trimmed)) return null;
  if (!trimmed.startsWith('/') && !trimmed.startsWith('~/') && !trimmed.startsWith('file://')) {
    return null;
  }
  return trimmed;
}

/**
 * Level 5 — full-height field inspector with safe Markdown rendering, JSON
 * pretty-printing, one-click Copy, and local file actions.
 */
export default function FieldPane({ schema, field, value, present, onClose }) {
  const isMd = present && looksLikeMarkdown(value, field);
  const [viewMode, setViewMode] = useState(isMd ? 'rendered' : 'raw');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setViewMode(present && looksLikeMarkdown(value, field) ? 'rendered' : 'raw');
    setCopied(false);
  }, [field, value, present]);

  const fieldHash = schema?.field_hashes?.[field] ?? null;
  const fieldDesc = schema?.field_descriptions?.[field] ?? null;
  const fileCandidate = pathCandidate(value);

  const file = useAsync(
    fileCandidate ? () => api.statFile(fileCandidate) : null,
    [fileCandidate],
  );

  const formattedText = present ? pretty(value) : '';
  const byteSize = present
    ? new TextEncoder().encode(typeof value === 'string' ? value : formattedText).length
    : 0;

  function copyValue() {
    const raw = typeof value === 'string' ? value : formattedText;
    navigator.clipboard?.writeText(raw);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  return (
    <div className="col col-field">
      <div className="col-head">
        <div className="col-title">
          <span className="step-num">5</span>
          <span>Field</span>
          <span className="spacer" style={{ flex: 1 }} />
          {present && (
            <button type="button" className="btn-icon" onClick={copyValue} title="Copy field value">
              {copied ? 'Copied ✓' : 'Copy'}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              className="btn-icon"
              onClick={onClose}
              title="Close field inspector"
              aria-label="Close field inspector"
            >
              ×
            </button>
          )}
        </div>
        <div
          className="row-main"
          style={{ marginTop: 6, alignItems: 'center' }}
        >
          <span className="row-name" style={{ fontWeight: 600, fontSize: 12.5 }}>
            {field}
          </span>
          {present && <span className="count">{formatBytes(byteSize)}</span>}
        </div>
        {fieldDesc && <div className="field-desc">{fieldDesc}</div>}
      </div>

      <div className="field-pane-body">
        <div className="field-content-section">
          <div className="section-head">
            <h3>Content</h3>
            {isMd && (
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className={`btn-icon${viewMode === 'rendered' ? ' btn-primary' : ''}`}
                  onClick={() => setViewMode('rendered')}
                >
                  Rendered
                </button>
                <button
                  type="button"
                  className={`btn-icon${viewMode === 'raw' ? ' btn-primary' : ''}`}
                  onClick={() => setViewMode('raw')}
                >
                  Raw
                </button>
              </div>
            )}
          </div>
          {!present ? (
            <pre className="field-content">—</pre>
          ) : isMd && viewMode === 'rendered' ? (
            <SafeMarkdown text={value} />
          ) : (
            <pre className="field-content">{formattedText}</pre>
          )}
        </div>

        {(fieldHash || file.data?.exists) && (
          <div className="section">
            <h3>Details</h3>
            <div className="kv-card">
              <dl className="kv">
                {fieldHash && (
                  <>
                    <dt>field hash</dt>
                    <dd title={fieldHash}>{short(fieldHash, 16)}</dd>
                  </>
                )}
                {file.data?.exists && (
                  <>
                    <dt>on disk</dt>
                    <dd>{formatBytes(file.data.size)}</dd>
                  </>
                )}
              </dl>
            </div>
          </div>
        )}

        {file.data?.exists && (
          <div className="section">
            <h3>Source file</h3>
            <div className="field-val" style={{ marginBottom: 7 }}>
              {file.data.resolved}
            </div>
            <div className="toolbar" style={{ marginTop: 0 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => api.openFile(fileCandidate).catch(() => {})}
                disabled={!file.data.openable}
                title={
                  file.data.openable
                    ? 'Open in the default application'
                    : 'Open is limited to display file types that are not executable'
                }
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => api.openFile(fileCandidate, { reveal: true }).catch(() => {})}
              >
                Reveal in Finder
              </button>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(file.data.resolved)}
              >
                Copy path
              </button>
            </div>
            {!file.data.openable && (
              <div className="note" style={{ marginTop: 6, color: 'var(--warn)' }}>
                Not a display file type — Reveal only.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
