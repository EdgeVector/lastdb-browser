// The open database, schema, key and field, mirrored into the URL hash so a
// reload keeps the position and a record can be linked. The hash never leaves
// the browser in a request.

export function readSelection() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (!params.get('db')) return null;
  return {
    database: params.get('db'),
    schema: params.get('schema'),
    key: params.has('key') ? { hash: params.get('key'), range: params.get('range') } : null,
    field: params.get('field'),
  };
}

export function writeSelection({ database, schema, key, field }) {
  const params = new URLSearchParams();
  if (database) params.set('db', database);
  if (schema) params.set('schema', schema);
  if (key) {
    params.set('key', key.hash);
    if (key.range != null) params.set('range', key.range);
  }
  if (field != null) params.set('field', field);
  const hash = params.toString();
  const { pathname, search } = window.location;
  window.history.replaceState(null, '', `${pathname}${search}${hash ? `#${hash}` : ''}`);
}
