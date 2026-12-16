import React, { useMemo, useState } from 'react';

/**
 * Level 2 — non-empty schemas on the selected database, grouped by owning app
 * with one-click app filter pills and clearable search.
 */
export default function SchemaList({
  database,
  catalog,
  loading,
  error,
  selected,
  onSelect,
  onRefresh,
}) {
  const [filter, setFilter] = useState('');
  const [appFilter, setAppFilter] = useState('');

  const all = catalog?.schemas ?? [];
  const nonEmpty = useMemo(() => all.filter((s) => s.has_data !== false), [all]);
  const hiddenEmpty = all.length - nonEmpty.length;

  const appCounts = useMemo(() => {
    const counts = new Map();
    for (const s of nonEmpty) {
      const app = s.owner_app_id || 'other';
      counts.set(app, (counts.get(app) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [nonEmpty]);

  const rows = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return nonEmpty
      .filter((s) => {
        if (appFilter && (s.owner_app_id || 'other') !== appFilter) return false;
        if (!needle) return true;
        return (
          (s.descriptive_name || '').toLowerCase().includes(needle) ||
          (s.name || '').toLowerCase().includes(needle) ||
          (s.owner_app_id || '').toLowerCase().includes(needle) ||
          (s.purpose_statement || '').toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => {
        const appCmp = (a.owner_app_id || '').localeCompare(b.owner_app_id || '');
        if (appCmp !== 0) return appCmp;
        return (a.descriptive_name || a.name).localeCompare(b.descriptive_name || b.name);
      });
  }, [nonEmpty, filter, appFilter]);

  const grouped = useMemo(() => {
    const groups = [];
    let current = null;
    for (const s of rows) {
      const app = s.owner_app_id || 'other';
      if (!current || current.app !== app) {
        current = { app, items: [] };
        groups.push(current);
      }
      current.items.push(s);
    }
    return groups;
  }, [rows]);

  if (!database) {
    return (
      <div className="col col-schemas">
        <div className="col-head">
          <div className="col-title">
            <span className="step-num">2</span>
            <span>Schemas</span>
          </div>
        </div>
        <div className="empty-state">
          <strong>No database selected</strong>
          Select a database in column 1 to browse its non-empty schemas.
        </div>
      </div>
    );
  }

  return (
    <div className="col col-schemas">
      <div className="col-head">
        <div className="col-title">
          <span className="step-num">2</span>
          <span>Schemas</span>
          {loading && <span className="spin" />}
          <span className="spacer" style={{ flex: 1 }} />
          <button
            type="button"
            className="btn-icon"
            onClick={onRefresh}
            disabled={loading}
            title="Reload schemas for this database"
          >
            ↻
          </button>
        </div>
        <div className="input-wrap" style={{ marginTop: 7 }}>
          <input
            placeholder="Filter schemas…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter && (
            <button
              type="button"
              className="input-clear"
              onClick={() => setFilter('')}
              title="Clear filter"
              aria-label="Clear filter"
            >
              ×
            </button>
          )}
        </div>
        {appCounts.length > 1 && (
          <div className="pill-strip" aria-label="Filter by app">
            <button
              type="button"
              className={`filter-pill${appFilter === '' ? ' active' : ''}`}
              onClick={() => setAppFilter('')}
            >
              all ({nonEmpty.length})
            </button>
            {appCounts.map(([app, count]) => (
              <button
                key={app}
                type="button"
                className={`filter-pill${appFilter === app ? ' active' : ''}`}
                onClick={() => setAppFilter(appFilter === app ? '' : app)}
              >
                {app} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <div className="err">{error}</div>}

      <div className="col-body">
        {loading && all.length === 0 && <div className="empty-state">Loading schemas…</div>}
        {!loading && !error && rows.length === 0 && (
          <div className="empty-state">
            {nonEmpty.length === 0 ? 'No schemas with keys in this database.' : 'No schemas match.'}
          </div>
        )}
        {grouped.map((group) => (
          <React.Fragment key={group.app}>
            <div className="group-header">
              <span>{group.app}</span>
              <span className="mono">{group.items.length}</span>
            </div>
            {group.items.map((s) => {
              const primary = s.record_keys?.primary;
              const altCount = Object.values(s.field_keys ?? {}).filter((mark) => mark.alternate_key || mark.sorted).length;
              const isHR = primary?.kind === 'hash_range';
              const fieldCount = (s.fields || []).length;
              return (
                <button
                  key={s.name}
                  type="button"
                  className={`row${selected?.name === s.name ? ' sel' : ''}`}
                  onClick={() => onSelect(s)}
                  title={`${s.name}${s.purpose_statement ? ` — ${s.purpose_statement}` : ''}`}
                >
                  <div className="row-main">
                    <span className="row-name">{s.descriptive_name || s.name}</span>
                    <span className="count" title={`${fieldCount} fields`}>
                      {fieldCount} {fieldCount === 1 ? 'field' : 'fields'}
                    </span>
                  </div>
                  <div className="row-sub">
                    <span className={`badge${isHR ? ' hr' : ''}`}>
                      {isHR
                        ? `HashRange${primary?.range_type ? ` · ${primary.range_type}` : ''}`
                        : 'Hash'}
                    </span>
                    {altCount > 0 && <span className="badge">+{altCount} marked</span>}
                  </div>
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>

      <div className="pager">
        <span>
          {filter.trim() || appFilter
            ? `${rows.length} of ${nonEmpty.length} ${nonEmpty.length === 1 ? 'schema' : 'schemas'}`
            : `${nonEmpty.length} ${nonEmpty.length === 1 ? 'schema' : 'schemas'}`}
          {hiddenEmpty > 0 ? ` · ${hiddenEmpty} empty hidden` : ''}
        </span>
      </div>
    </div>
  );
}
