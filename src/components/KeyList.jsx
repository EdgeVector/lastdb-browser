import React, { useState } from 'react';
import * as api from '../api.js';
import { useAsync } from '../useAsync.js';

const PAGE_SIZES = [25, 50, 100, 250];
const FIRST_PAGE = { page: { cursor: null, start: 0 }, history: [] };

/** Cursor position of one paged listing, with the earlier pages for "previous". */
function usePager() {
  const [{ page, history }, setState] = useState(FIRST_PAGE);
  return {
    page,
    hasPrevious: history.length > 0,
    previous: () =>
      setState((s) => ({ page: s.history[s.history.length - 1], history: s.history.slice(0, -1) })),
    next: (cursor, count) =>
      setState((s) => ({
        page: { cursor, start: s.page.start + count },
        history: [...s.history, s.page],
      })),
    reset: () => setState(FIRST_PAGE),
  };
}

/**
 * Level 3 — keys in the selected schema on the selected database.
 *
 *  · BROWSE pages primary keys via `POST /app/v6/read` (`kind: "key_list"`).
 *  · KEYED LOOKUP queries one key or range via `POST /app/v6/read` (`ReadByKey` /
 *    `ReadByRange`), using either the primary key or a named alternate key.
 */
export default function KeyList({ database, schema, selectedKey, onSelect }) {
  const [limit, setLimit] = useState(50);
  const browsePager = usePager();
  const lookupPager = usePager();
  const [mode, setMode] = useState('browse'); // 'browse' | 'lookup'
  const [via, setVia] = useState('');
  const [hashInput, setHashInput] = useState('');
  const [rangeInput, setRangeInput] = useState('');
  const [lookup, setLookupSpec] = useState(null);

  // A different lookup starts again at its first page.
  function setLookup(spec) {
    lookupPager.reset();
    setLookupSpec(spec);
  }

  const primaryDef = schema?.record_keys?.primary ?? { kind: 'hash' };
  const marks = schema?.field_keys ?? {};
  const altNames = Object.keys(marks).filter((name) => marks[name].alternate_key || marks[name].sorted);
  const isSorted = Boolean(via && marks[via]?.sorted);
  const isHashRange = !via && primaryDef.kind === 'hash_range';

  const result = useAsync(
    !database || !schema
      ? null
      : mode === 'lookup'
        ? lookup
          ? () => api.keyLookup(database.id, schema.name, lookup, {
              cursor: lookupPager.page.cursor,
              limit,
            })
          : null
        : () => api.keyList(database.id, schema.name, { cursor: browsePager.page.cursor, limit }),
    [
      database?.id,
      schema?.name,
      mode,
      browsePager.page.cursor,
      lookupPager.page.cursor,
      limit,
      JSON.stringify(lookup),
    ],
  );

  const { loading, error } = result;
  const data = result.data ?? null;
  const rows = data?.keys ?? [];

  const pager = mode === 'browse' ? browsePager : lookupPager;

  function nextPage() {
    if (data?.next_cursor) pager.next(data.next_cursor, rows.length);
  }

  function runLookup(e) {
    e.preventDefault();
    if (isSorted) {
      setLookup({ kind: 'range', via, range: { kind: 'sorted' } });
      return;
    }
    const hash = hashInput.trim();
    if (!hash) return;
    if (via) {
      setLookup({ kind: 'range', via, range: { kind: 'all', hash } });
      return;
    }
    const range = rangeInput.trim();
    if (isHashRange && range) {
      setLookup({ kind: 'key', key: { hash, range } });
    } else if (isHashRange && !range) {
      setLookup({ kind: 'range', range: { kind: 'all', hash } });
    } else {
      setLookup({ kind: 'key', key: { hash } });
    }
  }

  function runPrefix() {
    const hash = hashInput.trim();
    const prefix = rangeInput.trim();
    if (!hash) return;
    setLookup({ kind: 'range', range: prefix ? { kind: 'prefix', hash, prefix } : { kind: 'all', hash } });
  }

  if (!database || !schema) {
    return (
      <div className="col col-keys">
        <div className="col-head">
          <div className="col-title">
            <span className="step-num">3</span>
            <span>Keys</span>
          </div>
        </div>
        <div className="empty-state">
          <strong>No schema selected</strong>
          Pick a schema in column 2 to browse or look up its keys.
        </div>
      </div>
    );
  }

  return (
    <div className="col col-keys">
      <div className="col-head">
        <div className="col-title">
          <span className="step-num">3</span>
          <span>Keys</span>
          {loading && <span className="spin" />}
          <span className="spacer" style={{ flex: 1 }} />
          <span className="mono" style={{ fontSize: 10, color: 'var(--fg-faint)', textTransform: 'none', letterSpacing: 0 }}>
            {schema.descriptive_name || schema.name}
          </span>
        </div>

        <div className="segmented" role="tablist" aria-label="Key query mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'browse'}
            className={mode === 'browse' ? 'active' : ''}
            onClick={() => setMode('browse')}
          >
            Browse
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'lookup'}
            className={mode === 'lookup' ? 'active' : ''}
            onClick={() => setMode('lookup')}
          >
            Keyed lookup
          </button>
        </div>

        {mode === 'lookup' && (
          <form onSubmit={runLookup} style={{ marginTop: 8, display: 'grid', gap: 6 }}>
            {altNames.length > 0 && (
              <select
                value={via}
                onChange={(e) => {
                  setVia(e.target.value);
                  setLookup(null);
                }}
                style={{ width: '100%' }}
              >
                <option value="">Primary key ({primaryDef.kind})</option>
                {altNames.map((name) => (
                  <option key={name} value={name}>
                    {marks[name].sorted ? 'Sorted' : 'Alternate'}: {name}
                  </option>
                ))}
              </select>
            )}
            {!isSorted && (
              <input
                placeholder={via ? 'Field value…' : 'Hash coordinate…'}
                value={hashInput}
                onChange={(e) => setHashInput(e.target.value)}
              />
            )}
            {isHashRange && (
              <input
                placeholder={`Range (${primaryDef.range_type || 'string'}, or prefix)…`}
                value={rangeInput}
                onChange={(e) => setRangeInput(e.target.value)}
              />
            )}
            <div className="toolbar" style={{ marginTop: 0 }}>
              <button type="submit" className="btn-primary" disabled={!isSorted && !hashInput.trim()}>
                {isSorted ? 'List in order' : via ? 'Find records' : isHashRange && rangeInput.trim()
                  ? 'Exact key'
                  : isHashRange
                    ? 'All under hash'
                    : 'Find key'}
              </button>
              {isHashRange && (
                <button type="button" onClick={runPrefix} disabled={!hashInput.trim()}>
                  Range prefix
                </button>
              )}
              {lookup && (
                <button
                  type="button"
                  onClick={() => {
                    setLookup(null);
                    setHashInput('');
                    setRangeInput('');
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      {error && <div className="err">{error}</div>}

      <div className="col-body">
        {mode === 'lookup' && !lookup && !error && (
          <div className="empty-state">
            <strong>Direct keyed lookup</strong>
            {isSorted ? 'List records in the selected order.' : via ? 'Enter a field value above.' :
              isHashRange ? 'Enter a hash and optional range or prefix above.' : 'Enter a hash above.'}
          </div>
        )}
        {!loading && !error && rows.length === 0 && (mode === 'browse' || lookup) && (
          <div className="empty-state">No matching keys found.</div>
        )}
        {rows.map((k, i) => {
          const isSel =
            selectedKey &&
            selectedKey.hash === k.hash &&
            (selectedKey.range ?? null) === (k.range ?? null);
          const fullTitle =
            k.range != null ? `${k.hash || '(empty)'} / ${k.range}` : k.hash || '(empty)';
          return (
            <button
              key={`${k.hash ?? ''}|${k.range ?? ''}|${i}`}
              type="button"
              className={`row${isSel ? ' sel' : ''}`}
              onClick={() => onSelect({ hash: k.hash ?? '', range: k.range ?? null })}
              title={fullTitle}
            >
              <div className="key-name">
                {k.hash ? k.hash : <span className="val-empty">(empty hash)</span>}
              </div>
              {k.range != null && <div className="range-sub">↳ {k.range}</div>}
            </button>
          );
        })}
      </div>

      <div className="pager">
        {(mode === 'browse' || lookup) && (
          <>
            <button
              type="button"
              className="btn-icon"
              onClick={pager.previous}
              disabled={!pager.hasPrevious || loading}
              title="Previous page"
            >
              ←
            </button>
            <button
              type="button"
              className="btn-icon"
              onClick={nextPage}
              disabled={!data?.has_more || loading}
              title="Next page"
            >
              →
            </button>
            <span className="mono" style={{ whiteSpace: 'nowrap' }} title="Position in this cursor-paged listing">
              {rows.length ? `${pager.page.start + 1}–${pager.page.start + rows.length}` : '0'}
            </span>
            {data?.has_more && (
              <span className="badge" title="More results: use → to see the next page">
                more
              </span>
            )}
          </>
        )}
        <span style={{ flex: 1 }} />
        <select
          value={limit}
          onChange={(e) => {
            setLimit(Number(e.target.value));
            browsePager.reset();
            lookupPager.reset();
          }}
          style={{ padding: '2px 6px', fontSize: 11 }}
          aria-label="Page size"
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}/page
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
