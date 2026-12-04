import React from 'react';
import { short } from '../api.js';

const PERMISSIONS = [
  ['read', 'Read records', 'Read'],
  ['write', 'Write records', 'Write'],
  ['propose', 'Submit proposals', 'Propose'],
  ['attach_files', 'Attach files', 'Files'],
  ['grant', 'Manage grants', 'Grants'],
  ['snapshot', 'Publish snapshots', 'Snapshots'],
  ['cleanup', 'Clean up', 'Cleanup'],
];

function Permissions({ may }) {
  if (!may || typeof may !== 'object') {
    return <div className="row-sub">Permissions unavailable</div>;
  }
  return (
    <div className="row-permissions" aria-label="Node permissions">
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
            title={`${fullLabel}: ${state}`}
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
 * `POST /v1/x/databases` (`list`). Can collapse into a slim rail once a
 * database is selected to give more horizontal room to deeper panes.
 */
export default function DatabaseList({
  databases,
  loading,
  error,
  selected,
  collapsed,
  onToggleCollapse,
  onSelect,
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
          return (
            <button
              key={db.id}
              type="button"
              className={`row${isSel ? ' sel' : ''}`}
              onClick={() => onSelect(db)}
            >
              <div className="row-main">
                <span className="row-name" title={db.id}>
                  {db.name || short(db.id, 8)}
                </span>
                {db.role && (
                  <span className="badge hr" aria-label={`Node grant: ${db.role}`}>
                    Grant: {db.role}
                  </span>
                )}
              </div>
              <div className="row-sub">
                {db.default && <span className="badge">default</span>}
                {db.state && <span>{db.state}</span>}
                {db.id && <span className="mono">· {short(db.id, 6)}</span>}
              </div>
              <Permissions may={db.may} />
            </button>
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
