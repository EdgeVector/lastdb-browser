import React from 'react';
import { short } from '../api.js';

const PERMISSIONS = [
  ['read', 'Read records'],
  ['write', 'Write records'],
  ['propose', 'Submit proposals'],
  ['attach_files', 'Attach files'],
  ['grant', 'Manage grants'],
  ['snapshot', 'Publish snapshots'],
  ['cleanup', 'Clean up'],
];

function Permissions({ may }) {
  if (!may || typeof may !== 'object') {
    return <div className="row-sub">Permissions unavailable</div>;
  }
  return (
    <div className="row-permissions" aria-label="Node permissions">
      {PERMISSIONS.map(([key, label]) => {
        const allowed = may[key];
        const state = allowed === true ? 'allowed' : allowed === false ? 'not granted' : 'unavailable';
        return (
          <span
            key={key}
            className={`badge permission-${allowed === true ? 'allowed' : allowed === false ? 'denied' : 'unknown'}`}
            aria-label={`${label}: ${state}`}
            title={`${label}: ${state}`}
          >
            {label}: {allowed === true ? 'yes' : allowed === false ? 'no' : '?'}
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
 * `POST /v1/x/databases` (`list`). No database kind is inferred.
 */
export default function DatabaseList({ databases, loading, error, selected, onSelect, onRefresh }) {
  const list = databases ?? [];

  return (
    <div className="col col-databases">
      <div className="col-head">
        <div className="col-title">
          <span>1 · Databases</span>
          {loading && <span className="spin" />}
          <span className="spacer" style={{ flex: 1 }} />
          <button onClick={onRefresh} disabled={loading} title="Refresh database list">
            ↻
          </button>
        </div>
      </div>

      {error && <div className="err">{error}</div>}

      <div className="col-body">
        {loading && list.length === 0 && <div className="empty">Loading databases…</div>}
        {!loading && !error && list.length === 0 && (
          <div className="empty">No databases registered on this node.</div>
        )}
        {list.map((db) => {
          const isSel = selected?.id === db.id;
          return (
            <button
              key={db.id}
              className={`row${isSel ? ' sel' : ''}`}
              onClick={() => onSelect(db)}
            >
              <div className="row-main">
                <span className="row-name">{db.name || short(db.id, 8)}</span>
                {db.role && <span className="badge" aria-label={`Node grant: ${db.role}`}>Grant: {db.role}</span>}
              </div>
              <div className="row-sub">
                {db.default && <span className="badge">default</span>}{' '}
                {db.state && <span>{db.state}</span>}
                {db.id ? ` · ${short(db.id, 6)}` : ''}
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
