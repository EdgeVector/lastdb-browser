import React from 'react';
import { short } from '../api.js';

export const PERMISSIONS = [
  ['read', 'Read records', 'Read'],
  ['write', 'Write records', 'Write'],
  ['propose', 'Submit proposals', 'Propose'],
  ['attach_files', 'Attach files', 'Files'],
  ['grant', 'Manage grants', 'Grants'],
  ['snapshot', 'Publish snapshots', 'Snapshots'],
  ['cleanup', 'Clean up', 'Cleanup'],
];

function Permissions({ may, onInspect }) {
  if (!may || typeof may !== 'object') {
    return <div className="row-sub">Permissions unavailable</div>;
  }
  return (
    <div
      className={`row-permissions${onInspect ? ' clickable' : ''}`}
      aria-label="Node permissions"
      onClick={
        onInspect
          ? (e) => {
              e.stopPropagation();
              onInspect();
            }
          : undefined
      }
      title={onInspect ? 'Click to inspect database grant settings' : undefined}
    >
      {PERMISSIONS.map(([key, fullLabel, shortLabel]) => {
        const allowed = may[key];
        const state =
          allowed === true ? 'allowed' : allowed === false ? 'not granted' : 'unavailable';
        const icon = allowed === true ? '✓' : allowed === false ? '–' : '?';
        return (
          <span
            key={key}
            className={`perm-chip permission-${
              allowed === true ? 'allowed' : allowed === false ? 'denied' : 'unknown'
            }`}
            aria-label={`${fullLabel}: ${state}`}
            title={
              onInspect
                ? `${fullLabel}: ${state} — click to inspect grant settings`
                : `${fullLabel}: ${state}`
            }
          >
            <span aria-hidden="true">{icon}</span>
            <span>{shortLabel}</span>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Level 1 — databases registered on the node.
 *
 * Every row shows the grants and current admission permissions returned by
 * `POST /app/v6/x/databases` (`list`). Clicking the `Grant: <role>` badge or any
 * permission chip opens the Grant Settings inspector (`grants` + `relays` +
 * `heads`). Can collapse into a slim rail once a database is selected to give
 * more horizontal room to deeper panes.
 */
export default function DatabaseList({
  databases,
  loading,
  error,
  selected,
  grantsDbId,
  collapsed,
  onToggleCollapse,
  onSelect,
  onInspectGrants,
  onRefresh,
}) {
  const list = databases ?? [];

  if (collapsed) {
    return (
      <div className="col col-databases collapsed">
        <div
          className="col-rail"
          onClick={onToggleCollapse}
          title="Expand Databases column"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onToggleCollapse();
            }
          }}
        >
          <button type="button" className="btn-icon" aria-label="Expand Databases column">
            »
          </button>
          <span className="col-rail-label">
            1 · DB{selected ? ` · ${selected.name || short(selected.id, 6)}` : ''}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="col col-databases">
      <div className="col-head">
        <div className="col-title">
          <span className="step-num">1</span>
          <span>Databases</span>
          {loading && <span className="spin" />}
          <span className="spacer" style={{ flex: 1 }} />
          <button
            type="button"
            className="btn-icon"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh database list"
          >
            ↻
          </button>
          {selected && onToggleCollapse && (
            <button
              type="button"
              className="btn-icon"
              onClick={onToggleCollapse}
              title="Collapse Databases column"
              aria-label="Collapse Databases column"
            >
              «
            </button>
          )}
        </div>
      </div>

      {error && <div className="err">{error}</div>}

      <div className="col-body">
        {loading && list.length === 0 && <div className="empty-state">Loading databases…</div>}
        {!loading && !error && list.length === 0 && (
          <div className="empty-state">No databases registered on this node.</div>
        )}
        {list.map((db) => {
          const isSel = selected?.id === db.id;
          const isGrantsOpen = grantsDbId === db.id;
          const inspect = onInspectGrants ? () => onInspectGrants(db) : null;
          return (
            <div
              key={db.id}
              role="button"
              tabIndex={0}
              className={`row${isSel ? ' sel' : ''}`}
              onClick={() => onSelect(db)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelect(db);
                }
              }}
            >
              <div className="row-main">
                <span className="row-name" title={db.id}>
                  {db.name || short(db.id, 8)}
                </span>
                <button
                  type="button"
                  className={`badge hr badge-btn${isGrantsOpen ? ' active' : ''}`}
                  aria-label={db.role ? `Node grant: ${db.role}` : 'Inspect grant settings'}
                  title="Inspect grant settings for this database"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (inspect) inspect();
                  }}
                >
                  {db.role ? `Grant: ${db.role}` : 'Grants'} ▸
                </button>
              </div>
              <div className="row-sub">
                {db.default && <span className="badge">default</span>}
                {db.state && <span>{db.state}</span>}
                {db.id && <span className="mono">· {short(db.id, 6)}</span>}
              </div>
              <Permissions may={db.may} onInspect={inspect} />
            </div>
          );
        })}
      </div>

      <div className="pager">
        <span>
          {list.length} {list.length === 1 ? 'database' : 'databases'}
        </span>
      </div>
    </div>
  );
}
