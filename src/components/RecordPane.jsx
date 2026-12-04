import React, { useMemo, useState } from 'react';
import { short } from '../api.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function formatBytes(n) {
  if (typeof n !== 'number') return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function renderFieldPreview(v) {
  if (v === null || v === undefined) {
    return <span className="val-empty">null</span>;
  }
  if (typeof v === 'boolean') {
    return <span className="badge">{v ? 'true' : 'false'}</span>;
  }
  if (typeof v === 'number') {
    return <span>{String(v)}</span>;
  }
  if (Array.isArray(v)) {
    if (v.length === 0) return <span className="val-empty">[] (0 items)</span>;
    if (v.length <= 10 && v.every((item) => typeof item === 'string' || typeof item === 'number')) {
      return (
        <div className="val-tags">
          {v.map((item, idx) => (
            <span key={idx} className="val-tag">
              {String(item)}
            </span>
          ))}
        </div>
      );
    }
    return <div className="field-val">{JSON.stringify(v, null, 2)}</div>;
  }
  if (typeof v === 'string') {
    if (v === '') return <span className="val-empty">empty</span>;
    if (ISO_DATE_RE.test(v)) {
      const d = new Date(v);
      const valid = !Number.isNaN(d.getTime());
      return (
        <div className="field-val">
          <span>{v}</span>
          {valid && <span className="val-meta-hint">({d.toLocaleString()})</span>}
        </div>
      );
    }
    const trimmed = v.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        return <div className="field-val">{JSON.stringify(JSON.parse(trimmed), null, 2)}</div>;
      } catch {
        /* render as plain string */
      }
    }
    return <div className="field-val">{v}</div>;
  }
  return <div className="field-val">{JSON.stringify(v, null, 2)}</div>;
}

/**
 * Level 4 — schema inspector (before a key is picked) and hydrated record view.
 */
export default function RecordPane({
  database,
  schema,
  selectedKey,
  recordData,
  loading,
  error,
  selectedField,
  onSelectField,
}) {
  const [copiedKey, setCopiedKey] = useState(false);
  const data = recordData;
  const fieldValues = data?.record ?? {};

  const orderedFields = useMemo(() => {
    const declared = schema?.fields ?? [];
    const seen = new Set(declared);
    const extra = Object.keys(fieldValues).filter((k) => !seen.has(k));
    return [...declared, ...extra];
  }, [schema?.fields, fieldValues]);

  function copyKeyText() {
    if (!selectedKey) return;
    const text =
      selectedKey.range != null ? `${selectedKey.hash}\t${selectedKey.range}` : selectedKey.hash;
    navigator.clipboard?.writeText(text);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1400);
  }

  if (!database || !schema) {
    return (
      <div className="col col-record">
        <div className="col-head">
          <div className="col-title">
            <span className="step-num">4</span>
            <span>Record</span>
          </div>
        </div>
        <div className="empty-state">
          <strong>Record &amp; Schema Inspector</strong>
          Select a database and schema to inspect its field definitions, then click any key to
          hydrate its record.
        </div>
      </div>
    );
  }

  const primary = schema.record_keys?.primary;
  const alternates = schema.record_keys?.alternates ?? {};
  const altEntries = Object.entries(alternates);

  return (
    <div className="col col-record">
      <div className="col-head">
        <div className="col-title">
          <span className="step-num">4</span>
          <span>{selectedKey ? 'Record' : 'Schema Overview'}</span>
          {loading && <span className="spin" />}
          <span className="spacer" style={{ flex: 1 }} />
          {selectedKey && (
            <button type="button" className="btn-icon" onClick={copyKeyText} title="Copy record key">
              {copiedKey ? 'Copied ✓' : 'Copy key'}
            </button>
          )}
        </div>
        <div style={{ marginTop: 5 }}>
          <div className="row-name" style={{ fontSize: 12.5, fontWeight: 600 }} title={schema.name}>
            {schema.descriptive_name || schema.name}
          </div>
          {selectedKey ? (
            <div className="range-sub" style={{ marginTop: 2 }}>
              <code>{selectedKey.hash || '(empty)'}</code>
              {selectedKey.range != null && (
                <>
                  {' '}
                  ↳ <code>{selectedKey.range}</code>
                </>
              )}
            </div>
          ) : (
            <div className="row-sub">
              <span className="mono">{schema.name}</span>
            </div>
          )}
        </div>
      </div>

      {error && <div className="err">{error}</div>}

      <div className="col-body">
        {!selectedKey && (
          <>
            <div
              style={{
                margin: '10px 12px 0',
                padding: '7px 10px',
                borderRadius: 6,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                fontSize: 11.5,
                color: 'var(--accent)',
              }}
            >
              Pick a key in column 3 to hydrate a record from <code>{schema.name}</code>.
            </div>

            <div className="section" style={{ borderTop: 'none' }}>
              <h3>Schema Definition</h3>
              <div className="kv-card">
                <dl className="kv">
                  <dt>identity</dt>
                  <dd>{schema.name}</dd>
                  <dt>database</dt>
                  <dd>{database.name || database.id}</dd>
                  <dt>type</dt>
                  <dd>{schema.schema_type}</dd>
                  <dt>primary key</dt>
                  <dd>
                    {primary?.kind === 'hash_range'
                      ? `hash + range (${primary.range_type || 'String'})`
                      : 'hash'}
                  </dd>
                  {altEntries.length > 0 && (
                    <>
                      <dt>alternates</dt>
                      <dd>
                        {altEntries
                          .map(([name, def]) =>
                            def.kind === 'hash_range'
                              ? `${name} (hash + ${def.range_type || 'String'})`
                              : `${name} (hash)`,
                          )
                          .join(', ')}
                      </dd>
                    </>
                  )}
                  {schema.owner_app_id && (
                    <>
                      <dt>owner app</dt>
                      <dd>{schema.owner_app_id}</dd>
                    </>
                  )}
                  {schema.identity_hash && (
                    <>
                      <dt>definition</dt>
                      <dd title={schema.identity_hash}>{short(schema.identity_hash, 12)}</dd>
                    </>
                  )}
                </dl>
              </div>
              {schema.purpose_statement && (
                <p className="note" style={{ margin: '8px 0 0' }}>
                  {schema.purpose_statement}
                </p>
              )}
            </div>

            <div className="section">
              <h3>Fields ({(schema.fields || []).length})</h3>
              {(schema.fields || []).map((f) => (
                <div
                  key={f}
                  style={{ padding: '7px 0', borderBottom: '1px solid var(--border)' }}
                >
                  <div className="field-head" style={{ marginBottom: 2 }}>
                    <span className="field-name">{f}</span>
                    {schema.field_types?.[f] && (
                      <span className="field-type">{typeName(schema.field_types[f])}</span>
                    )}
                  </div>
                  {schema.field_descriptions?.[f] && (
                    <div className="field-desc">{schema.field_descriptions[f]}</div>
                  )}
                  {schema.field_hashes?.[f] && (
                    <div
                      className="field-desc mono"
                      style={{ color: 'var(--fg-faint)' }}
                      title={schema.field_hashes[f]}
                    >
                      hash {short(schema.field_hashes[f], 12)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {selectedKey && !loading && !error && !data && (
          <div className="empty-state">Nothing resolved at that key.</div>
        )}

        {selectedKey && data && (
          <>
            <div className="section" style={{ borderTop: 'none' }}>
              <h3>Record Metadata</h3>
              <div className="kv-card">
                <dl className="kv">
                  <dt>revision</dt>
                  <dd title={data.revision}>{short(data.revision, 14)}</dd>
                  {data.created_by && (
                    <>
                      <dt>created by</dt>
                      <dd title={data.created_by}>{short(data.created_by, 14)}</dd>
                    </>
                  )}
                  {data.updated_by && (
                    <>
                      <dt>updated by</dt>
                      <dd title={data.updated_by}>{short(data.updated_by, 14)}</dd>
                    </>
                  )}
                  {data.file && (
                    <>
                      <dt>file</dt>
                      <dd>
                        {formatBytes(data.file.size)}
                        {data.file.media_type ? ` · ${data.file.media_type}` : ''}
                        {data.file.name ? ` · ${data.file.name}` : ''}
                      </dd>
                    </>
                  )}
                  {data.inline_file && (
                    <>
                      <dt>inline file</dt>
                      <dd>
                        {formatBytes(data.inline_file.size)}
                        {data.inline_file.media_type ? ` · ${data.inline_file.media_type}` : ''}
                        {data.inline_file.name ? ` · ${data.inline_file.name}` : ''}
                      </dd>
                    </>
                  )}
                </dl>
              </div>
            </div>

            {orderedFields.map((f) => {
              const present = f in fieldValues;
              const ft = typeName(schema.field_types?.[f]);
              return (
                <div
                  key={f}
                  className={`field${selectedField === f ? ' sel' : ''}`}
                  onClick={() => present && onSelectField(f)}
                  role={present ? 'button' : undefined}
                  tabIndex={present ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (present && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelectField(f);
                    }
                  }}
                  style={present ? undefined : { cursor: 'default', opacity: 0.55 }}
                >
                  <div className="field-head">
                    <span className="field-name">{f}</span>
                    {ft && <span className="field-type">{ft}</span>}
                    {present && <span className="field-chevron">→</span>}
                  </div>
                  {present ? (
                    renderFieldPreview(fieldValues[f])
                  ) : (
                    <span className="val-empty">absent</span>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

function typeName(t) {
  if (!t) return '';
  if (typeof t === 'string') return t;
  if (t.Array) return `Array<${typeName(t.Array)}>`;
  return JSON.stringify(t);
}
