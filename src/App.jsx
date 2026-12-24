import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api.js';
import { short } from './api.js';
import { useAsync } from './useAsync.js';
import { readSelection, writeSelection } from './urlSelection.js';
import SyncNotice from './components/SyncNotice.jsx';
import DatabaseList from './components/DatabaseList.jsx';
import SchemaList from './components/SchemaList.jsx';
import KeyList from './components/KeyList.jsx';
import RecordPane from './components/RecordPane.jsx';
import FieldPane from './components/FieldPane.jsx';
import RequestLog from './components/RequestLog.jsx';
import GrantSettingsModal from './components/GrantSettingsModal.jsx';

/**
 * Format a socket path so its tail (`apps.sock` / `owner.sock` + parent dir)
 * stays visible even in compact viewports, while `title` carries the full path.
 */
function formatSocketLabel(sock) {
  if (!sock) return '';
  const parts = sock.split('/').filter(Boolean);
  if (parts.length <= 2) return sock;
  const tail = parts.slice(-2).join('/');
  return sock.length > 34 ? `…/${tail}` : sock;
}

/**
 * Drill-down flow:
 *
 *   databases ──▶ schemas ──▶ keys ──▶ record (──▶ field inspector on click)
 *
 * Selecting at level N clears N+1 downward, so nothing below the open pane is
 * stale, and nothing below it is fetched until opened.
 */
export default function App() {
  const [databases, setDatabases] = useState([]);
  const [dbState, setDbState] = useState({ loading: true, error: null });
  const [syncNotice, setSyncNotice] = useState(null);
  const listRequest = useRef(0);
  const [database, setDatabase] = useState(null);
  const [dbCollapsed, setDbCollapsed] = useState(false);

  const [catalog, setCatalog] = useState(null);
  const [catalogState, setCatalogState] = useState({ loading: false, error: null });
  const [schema, setSchema] = useState(null);

  const [key, setKey] = useState(null);
  const [field, setField] = useState(null);
  const [grantsDbId, setGrantsDbId] = useState(null);
  const [status, setStatus] = useState(null);
  const columnsRef = useRef(null);
  // The linked selection still to be opened. A click by the user drops it.
  const restore = useRef(undefined);
  if (restore.current === undefined) restore.current = readSelection();

  const loadDatabases = useCallback(async () => {
    const request = ++listRequest.current;
    setDbState({ loading: true, error: null });
    try {
      const list = await api.databases();
      if (listRequest.current !== request) return;
      setDatabases(list.databases);
      setSyncNotice(list.notice);
      setDbState({ loading: false, error: null });
    } catch (err) {
      if (listRequest.current === request) setDbState({ loading: false, error: err.message });
    }
  }, []);

  // Read the same local notice while the window is visible. A manual reload
  // wins over an older background read. Never reset the open data panes.
  useEffect(() => {
    if (dbState.loading || dbState.error) return;
    let pending = false;
    let stopped = false;
    async function refresh() {
      if (document.hidden || pending || stopped) return;
      const request = listRequest.current;
      pending = true;
      try {
        const { notice } = await api.databases();
        if (!stopped && listRequest.current === request) setSyncNotice(notice);
      } catch {
        // A local connection error cannot establish that a payment recovered.
      } finally {
        pending = false;
      }
    }
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [dbState]);

  const loadSchemas = useCallback(async (dbId) => {
    if (!dbId) {
      setCatalog(null);
      setCatalogState({ loading: false, error: null });
      return;
    }
    setCatalogState({ loading: true, error: null });
    try {
      const data = await api.schemas(dbId);
      setCatalog(data);
      setCatalogState({ loading: false, error: null });
    } catch (err) {
      setCatalog(null);
      setCatalogState({ loading: false, error: err.message });
    }
  }, []);

  useEffect(() => {
    api.health().then(setStatus).catch(() => setStatus({ ok: false }));
    loadDatabases();
  }, [loadDatabases]);

  useEffect(() => {
    if (database?.id) {
      loadSchemas(database.id);
    } else {
      setCatalog(null);
      setCatalogState({ loading: false, error: null });
    }
  }, [database?.id, loadSchemas]);

  // Single source of truth for the open record, shared by RecordPane and FieldPane.
  const recordResult = useAsync(
    !database || !schema || !key
      ? null
      : () => api.record(database.id, schema.name, key),
    [database?.id, schema?.name, key?.hash, key?.range],
  );

  // Declared before the restore effect, so a half-restored selection never
  // replaces the link being opened.
  useEffect(() => {
    if (restore.current) return;
    writeSelection({ database: database?.id, schema: schema?.name, key, field });
  }, [database?.id, schema?.name, key?.hash, key?.range, field]);

  // Open the linked selection one level at a time as each list arrives.
  useEffect(() => {
    const want = restore.current;
    if (!want || dbState.loading || dbState.error) return;
    if (!database) {
      const db = databases.find((d) => d.id === want.database);
      if (db) setDatabase(db);
      else restore.current = null;
      return;
    }
    if (!want.schema) {
      restore.current = null;
      return;
    }
    if (!catalog) return;
    restore.current = null;
    const linked = catalog.schemas.find((s) => s.name === want.schema);
    if (!linked) return;
    setSchema(linked);
    setKey(want.key);
    setField(want.key ? want.field : null);
  }, [databases, dbState, database, catalog]);

  function scrollColumnIntoView(selector) {
    requestAnimationFrame(() => {
      const el = columnsRef.current?.querySelector(selector);
      el?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    });
  }

  function selectDatabase(db) {
    restore.current = null;
    setDatabase(db);
    setSchema(null);
    setKey(null);
    setField(null);
    scrollColumnIntoView('.col-schemas');
  }

  function selectSchema(s) {
    restore.current = null;
    setSchema(s);
    setKey(null);
    setField(null);
    scrollColumnIntoView('.col-keys');
  }

  function selectKey(k) {
    const same =
      key != null && key.hash === k.hash && (key.range ?? null) === (k.range ?? null);
    setKey(k);
    if (!same) setField(null);
    scrollColumnIntoView('.col-record');
  }

  function selectField(f) {
    setField(f);
    if (f != null) setDbCollapsed(true);
    requestAnimationFrame(() => {
      if (columnsRef.current) {
        columnsRef.current.scrollTo({
          left: columnsRef.current.scrollWidth,
          behavior: 'smooth',
        });
      }
    });
  }

  const recordData = recordResult.data ?? null;
  const fieldValues = recordData?.record ?? {};
  const statusTone = status == null ? 'unknown' : status.ok ? 'up' : 'down';
  const grantsDatabase = grantsDbId
    ? databases.find((d) => d.id === grantsDbId) ?? (database?.id === grantsDbId ? database : null)
    : null;

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">DB</span>
          <h1>LastDB Browser</h1>
        </div>

        <span className={`status-pill ${statusTone}`} title={status?.refusal || undefined}>
          <span className={`dot ${statusTone}`} />
          {status == null
            ? 'connecting…'
            : status.ok
              ? 'node up'
              : status.refusal
                ? 'unsupported LastDB version'
                : 'node unreachable'}
        </span>

        {status?.socket && (
          <span className="socket-chip" title={status.socket}>
            {formatSocketLabel(status.socket)}
          </span>
        )}

        <nav className="breadcrumbs" aria-label="Selection path">
          <button
            type="button"
            className={`crumb${!database ? ' active' : ''}`}
            onClick={() => {
              setDbCollapsed(false);
              scrollColumnIntoView('.col-databases');
            }}
            title={database ? `Database: ${database.name || database.id}` : 'Select a database'}
          >
            {database ? database.name || short(database.id, 8) : 'databases'}
          </button>
          {database && (
            <button
              type="button"
              className={`badge hr badge-btn${grantsDbId === database.id ? ' active' : ''}`}
              onClick={() => setGrantsDbId(database.id)}
              title={`Inspect grant settings for ${database.name || database.id}`}
            >
              {database.role ? `Grant: ${database.role}` : 'Grants'} ▸
            </button>
          )}
          {database && (
            <>
              <span className="crumb-sep">›</span>
              <button
                type="button"
                className={`crumb${!schema ? ' active' : ''}`}
                onClick={() => scrollColumnIntoView('.col-schemas')}
                title={schema ? `Schema: ${schema.name}` : 'Select a schema'}
              >
                {schema ? schema.descriptive_name || schema.name : 'schemas'}
              </button>
            </>
          )}
          {schema && (
            <>
              <span className="crumb-sep">›</span>
              <button
                type="button"
                className={`crumb${key && !field ? ' active' : ''}`}
                onClick={() => scrollColumnIntoView(key ? '.col-record' : '.col-keys')}
                title={key ? `Key: ${key.hash}${key.range != null ? ` / ${key.range}` : ''}` : 'Select a key'}
              >
                {key ? short(key.hash, 12) : 'keys'}
              </button>
            </>
          )}
          {field && (
            <>
              <span className="crumb-sep">›</span>
              <button
                type="button"
                className="crumb active"
                onClick={() => scrollColumnIntoView('.col-field')}
                title={`Field: ${field}`}
              >
                {field}
              </button>
            </>
          )}
        </nav>

        <span className="spacer" />

        <span className="shortcut-legend" aria-label="Keyboard shortcuts">
          <kbd>Tab</kbd><span>focus</span>
          <kbd>Enter</kbd><span>select</span>
        </span>
      </div>

      <SyncNotice key={syncNotice?.state} notice={syncNotice} />

      <div className="columns" ref={columnsRef}>
        <DatabaseList
          databases={databases}
          loading={dbState.loading}
          error={dbState.error}
          selected={database}
          grantsDbId={grantsDbId}
          collapsed={dbCollapsed}
          onToggleCollapse={() => setDbCollapsed((c) => !c)}
          onSelect={selectDatabase}
          onInspectGrants={(db) => setGrantsDbId(db.id)}
          onRefresh={loadDatabases}
        />
        <SchemaList
          key={database?.id ?? 'no-db'}
          database={database}
          catalog={catalog}
          loading={catalogState.loading}
          error={catalogState.error}
          selected={schema}
          onSelect={selectSchema}
          onRefresh={() => database && loadSchemas(database.id)}
        />
        <KeyList
          key={`${database?.id ?? 'no-db'}:${schema?.name ?? 'no-schema'}`}
          database={database}
          schema={schema}
          selectedKey={key}
          onSelect={selectKey}
        />
        <RecordPane
          database={database}
          schema={schema}
          selectedKey={key}
          recordData={recordData}
          loading={recordResult.loading}
          error={recordResult.error}
          selectedField={field}
          onSelectField={selectField}
        />
        {field != null && (
          <FieldPane
            schema={schema}
            field={field}
            value={fieldValues[field]}
            present={recordData != null && field in fieldValues}
            onClose={() => setField(null)}
          />
        )}
      </div>

      <RequestLog />

      {grantsDatabase && (
        <GrantSettingsModal
          databases={databases}
          database={grantsDatabase}
          activeDatabaseId={database?.id ?? null}
          onSelectInspectDb={(db) => setGrantsDbId(db.id)}
          onBrowseDatabase={selectDatabase}
          onClose={() => setGrantsDbId(null)}
        />
      )}
    </div>
  );
}
