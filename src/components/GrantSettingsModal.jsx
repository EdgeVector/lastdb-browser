import React, { useCallback, useEffect, useState } from 'react';
import * as api from '../api.js';
import { short } from '../api.js';
import { PERMISSIONS } from './DatabaseList.jsx';

function formatDurationMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—';
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = ms / 3_600_000;
  if (hr < 48) {
    const roundedHr = Number.isInteger(hr) ? hr : hr.toFixed(1);
    return hr === 24 ? '24h (1 day)' : `${roundedHr}h`;
  }
  const days = Math.round(ms / 86_400_000);
  return `${days}d`;
}

function formatRelativeMs(targetMs, nowMs) {
  const diff = targetMs - nowMs;
  const absSec = Math.round(Math.abs(diff) / 1000);
  let span;
  if (absSec < 60) span = `${absSec}s`;
  else if (absSec < 3600) span = `${Math.round(absSec / 60)}m`;
  else if (absSec < 48 * 3600) span = `${Math.round(absSec / 3600)}h`;
  else span = `${Math.round(absSec / 86_400)}d`;
  return diff >= 0 ? `in ${span}` : `${span} ago`;
}

function formatEpochMs(ms, nowMs) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const local = d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return {
    local,
    iso: d.toISOString(),
    relative: formatRelativeMs(ms, nowMs),
    inFuture: ms > nowMs,
  };
}

function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard unavailable in non-secure context; ignore cleanly.
    }
  }
  return (
    <button type="button" className="btn-icon" onClick={handleCopy} title={`Copy ${text}`}>
      {copied ? 'Copied ✓' : label}
    </button>
  );
}

function roleBadgeClass(role) {
  if (role === 'write') return 'badge hr';
  if (role === 'submit') return 'badge role-submit';
  if (role === 'read') return 'badge role-read';
  return 'badge';
}

export default function GrantSettingsModal({
  databases,
  database,
  activeDatabaseId,
  onSelectInspectDb,
  onBrowseDatabase,
  onClose,
}) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [reloadTick, setReloadTick] = useState(0);

  const loadGrants = useCallback(async (db) => {
    if (!db?.id) return;
    setState((prev) => ({ loading: true, error: null, data: prev.dbId === db.id ? prev.data : null, dbId: db.id }));
    try {
      const data = await api.databaseGrants(db.id, db.name || db.id);
      setState({ loading: false, error: null, data, dbId: db.id });
    } catch (err) {
      setState({ loading: false, error: err.message, data: null, dbId: db.id });
    }
  }, []);

  useEffect(() => {
    loadGrants(database);
  }, [database, reloadTick, loadGrants]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!database) return null;

  const nowMs = Date.now();
  const payload = state.data;
  const grants = payload?.grants ?? null;
  const members = Array.isArray(grants?.members) ? grants.members : [];
  const relays = Array.isArray(payload?.relays?.urls) ? payload.relays.urls : [];
  const heads = Array.isArray(payload?.heads?.heads) ? payload.heads.heads : [];
  const publicReadActive = grants?.any === 'read';
  const publicUntil = formatEpochMs(grants?.any_until_ms, nowMs);
  const publicRenew = formatEpochMs(grants?.any_renew_until_ms, nowMs);
  const may = database.may && typeof database.may === 'object' ? database.may : null;
  const isCurrentlyBrowsed = activeDatabaseId === database.id;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Grant settings for ${database.name || database.id}`}
    >
      <div className="modal-sheet">
        <div className="modal-head">
          <div className="modal-eyebrow-row">
            <span className="col-title">
              <span className="step-num">G</span>
              <span>Database Grant Settings</span>
              {state.loading && <span className="spin" />}
            </span>
            <div className="modal-actions">
              {!isCurrentlyBrowsed && onBrowseDatabase && (
                <button
                  type="button"
                  onClick={() => {
                    onBrowseDatabase(database);
                    onClose();
                  }}
                  title="Select this database in column 1 and browse its schemas"
                >
                  Browse schemas →
                </button>
              )}
              <button
                type="button"
                className="btn-icon"
                onClick={() => setReloadTick((n) => n + 1)}
                disabled={state.loading}
                title="Refresh grant settings from node"
              >
                ↻
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={onClose}
                aria-label="Close grant settings"
                title="Close (Esc)"
              >
                ×
              </button>
            </div>
          </div>

          {Array.isArray(databases) && databases.length > 1 && (
            <div className="pill-strip" style={{ paddingTop: 7, paddingBottom: 0 }}>
              {databases.map((db) => {
                const active = db.id === database.id;
                return (
                  <button
                    key={db.id}
                    type="button"
                    className={`filter-pill${active ? ' active' : ''}`}
                    onClick={() => onSelectInspectDb(db)}
                  >
                    {db.name || short(db.id, 8)}
                    {db.role ? ` · ${db.role}` : ''}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grant-db-banner">
            <div>
              <div className="grant-db-title">
                <span className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                  {database.name || short(database.id, 12)}
                </span>
                {database.role && (
                  <span className={roleBadgeClass(database.role)}>Node grant: {database.role}</span>
                )}
                {database.default && <span className="badge">default</span>}
                {database.state && <span className="badge">{database.state}</span>}
              </div>
              <div className="grant-db-id mono">{database.id}</div>
            </div>
            <CopyButton text={database.id} label="Copy ID" />
          </div>
        </div>

        <div className="modal-body">
          {state.error && <div className="err">{state.error}</div>}

          {/* Section 1: Folded signed sharing grants */}
          <div className="section" style={{ borderTop: 'none' }}>
            <div className="section-head">
              <h3>Signed Sharing Grants</h3>
              {grants?.writerSeq != null && (
                <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-dim)' }}>
                  writer seq #{grants.writerSeq}
                </span>
              )}
            </div>

            {payload?.cloud_connected === false ? (
              <div className="kv-card">
                <div className="note">
                  <strong>Local-only node:</strong> {payload.cloud_note || 'No cloud account connected.'}{' '}
                  Signed cross-node sharing grants are unavailable until LastDB Cloud is connected;
                  this node&apos;s local capabilities are listed below.
                </div>
              </div>
            ) : (
              <>
                <div className="grant-summary-grid">
                  <div className="kv-card">
                    <div className="grant-stat-label">Public Read</div>
                    <div className="grant-stat-value">
                      {publicReadActive ? (
                        <span className="perm-chip permission-allowed">✓ Active (open read)</span>
                      ) : (
                        <span className="badge">Off · Members only</span>
                      )}
                    </div>
                    {publicReadActive && (
                      <div className="note" style={{ marginTop: 5 }}>
                        {publicUntil && (
                          <div>
                            Ends {publicUntil.local} ({publicUntil.relative})
                          </div>
                        )}
                        {grants?.any_period_ms != null && (
                          <div>Period: {formatDurationMs(grants.any_period_ms)}</div>
                        )}
                        {publicRenew && (
                          <div>
                            Auto-renews until {publicRenew.local} ({publicRenew.relative})
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="kv-card">
                    <div className="grant-stat-label">Granted Members</div>
                    <div className="grant-stat-value mono" style={{ fontSize: 13, fontWeight: 600 }}>
                      {state.loading && !grants
                        ? 'Loading…'
                        : `${members.length} active ${members.length === 1 ? 'member' : 'members'}`}
                    </div>
                    {grants?.entryHash ? (
                      <div
                        className="note mono"
                        style={{ marginTop: 5, display: 'flex', alignItems: 'center', gap: 6 }}
                        title={`Latest grant entry hash: ${grants.entryHash}`}
                      >
                        <span>entry {short(grants.entryHash, 8)}</span>
                        <CopyButton text={grants.entryHash} label="Copy" />
                      </div>
                    ) : (
                      <div className="note" style={{ marginTop: 5 }}>
                        No signed grant entries published
                      </div>
                    )}
                  </div>
                </div>

                {!state.loading && members.length === 0 ? (
                  <div className="kv-card" style={{ marginTop: 8 }}>
                    <div className="note">
                      No external member node keys currently hold a grant on{' '}
                      <code>{database.name || short(database.id, 8)}</code> (owner-only access).
                    </div>
                  </div>
                ) : (
                  <div className="grant-members-list">
                    {members.map((m) => {
                      const untilInfo = formatEpochMs(m.until_ms, nowMs);
                      const renewInfo = formatEpochMs(m.renew_until_ms, nowMs);
                      const isRemoving =
                        typeof m.renew_until_ms === 'number' && m.renew_until_ms <= nowMs;
                      const isAutoRenewing =
                        typeof m.renew_until_ms === 'number' && m.renew_until_ms > nowMs;

                      return (
                        <div key={m.nodeKey} className="grant-member-card">
                          <div className="grant-member-head">
                            <span className="mono grant-member-key" title={m.nodeKey}>
                              {short(m.nodeKey, 12)}
                            </span>
                            <span className={roleBadgeClass(m.role)}>Role: {m.role}</span>
                            {isAutoRenewing && (
                              <span className="perm-chip permission-allowed">↻ Auto-renewing</span>
                            )}
                            {isRemoving && (
                              <span className="badge role-submit">Ending after current period</span>
                            )}
                            {!isAutoRenewing && !isRemoving && (
                              <span className="badge">Single period</span>
                            )}
                            <span style={{ flex: 1 }} />
                            <CopyButton text={m.nodeKey} label="Copy key" />
                          </div>

                          <dl className="kv" style={{ marginTop: 7 }}>
                            <dt>node key</dt>
                            <dd>{m.nodeKey}</dd>

                            <dt>current period ends</dt>
                            <dd>
                              {untilInfo ? (
                                <>
                                  {untilInfo.local}
                                  <span className="val-meta-hint">({untilInfo.relative})</span>
                                </>
                              ) : (
                                String(m.until_ms ?? '—')
                              )}
                            </dd>

                            {m.period_ms != null && (
                              <>
                                <dt>grant period</dt>
                                <dd>{formatDurationMs(m.period_ms)}</dd>
                              </>
                            )}

                            {m.renew_until_ms != null && (
                              <>
                                <dt>auto-renews until</dt>
                                <dd>
                                  {renewInfo ? (
                                    <>
                                      {renewInfo.local}
                                      <span className="val-meta-hint">({renewInfo.relative})</span>
                                    </>
                                  ) : (
                                    String(m.renew_until_ms)
                                  )}
                                </dd>
                              </>
                            )}
                          </dl>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Section 2: This node's effective admission (`may`) */}
          <div className="section">
            <div className="section-head">
              <h3>This Node&apos;s Effective Permissions</h3>
              {grants?.user_hash && (
                <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-faint)' }}>
                  account {short(grants.user_hash, 8)}
                </span>
              )}
            </div>

            {!may ? (
              <div className="note">
                Permissions unavailable (database store is not currently open on this node).
              </div>
            ) : (
              <div className="grant-perm-grid">
                {PERMISSIONS.map(([permKey, fullLabel]) => {
                  const allowed = may[permKey];
                  const tone =
                    allowed === true ? 'allowed' : allowed === false ? 'denied' : 'unknown';
                  const statusText =
                    allowed === true ? '✓ Allowed' : allowed === false ? '– Not granted' : '? Unknown';
                  return (
                    <div key={permKey} className="grant-perm-row">
                      <div>
                        <div className="grant-perm-title">{fullLabel}</div>
                        <div className="mono" style={{ fontSize: 10, color: 'var(--fg-faint)' }}>
                          may.{permKey}
                        </div>
                      </div>
                      <span className={`perm-chip permission-${tone}`}>{statusText}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {(database.publisher || database.publish || database.snapshot) && (
              <div className="kv-card" style={{ marginTop: 8 }}>
                <dl className="kv">
                  {database.publisher && (
                    <>
                      <dt>publisher key</dt>
                      <dd>{database.publisher}</dd>
                    </>
                  )}
                  {database.snapshot && (
                    <>
                      <dt>snapshot</dt>
                      <dd>{database.snapshot}</dd>
                    </>
                  )}
                  {database.publish && (
                    <>
                      <dt>pending proposals</dt>
                      <dd>
                        {database.publish.pending == null
                          ? 'uninspected'
                          : String(database.publish.pending)}
                      </dd>
                      {database.publish.lastAttempt && (
                        <>
                          <dt>last relay attempt</dt>
                          <dd>
                            {database.publish.lastAttempt.outcome} at{' '}
                            {database.publish.lastAttempt.at}
                            {database.publish.lastAttempt.status != null
                              ? ` (${database.publish.lastAttempt.status})`
                              : ''}
                          </dd>
                        </>
                      )}
                    </>
                  )}
                </dl>
              </div>
            )}
          </div>

          {/* Section 3: Signed relays and publisher stream tips */}
          {payload?.cloud_connected !== false && (
            <div className="section">
              <h3>Signed Relays &amp; Stream Heads</h3>
              <div className="kv-card">
                <dl className="kv">
                  <dt>signed relays</dt>
                  <dd>
                    {relays.length > 0 ? relays.join(', ') : <span className="val-empty">none declared</span>}
                  </dd>
                  <dt>stream heads</dt>
                  <dd>
                    {heads.length > 0 ? (
                      heads.map((h) => (
                        <div key={`${h.deviceId}:${h.writerSeq}`}>
                          device {short(h.deviceId, 8)} · seq #{h.writerSeq} · {short(h.entryHash, 8)}
                        </div>
                      ))
                    ) : (
                      <span className="val-empty">none held</span>
                    )}
                  </dd>
                </dl>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
