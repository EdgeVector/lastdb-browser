# LastDB Browser

**A read-only browser for a local LastDB node: databases, schemas, keys, records and fields.**

A [LastDB](https://lastdb.com) app. LastDB lets you build collaborative apps without running infrastructure.

[All apps](https://lastdb.com/apps) · [Install LastDB](https://lastdb.com/docs/install) · [Build an app](https://lastdb.com/developer)

An interactive read-only browser for a local LastDB node. Five columns, five levels:

```
databases ──▶ schemas ──▶ keys ──▶ record ──▶ field
```

1. Select a database on the node to load its schemas.
   Each database shows its grant role and current node permissions. Permissions are
   reported by the node; an unopened database shows them as unavailable.
2. Select a schema to inspect its definition and list its keys.
3. Select a key (via cursor-paged browse or keyed lookup, including named alternate keys) to read its record.
4. Inspect the record's metadata (`revision`, `created_by`, `updated_by`, `file`) and field values.
5. Click any field to view its pretty-printed content, field hash, and local file actions without another node request.

## Run

```bash
lastdb app install lastdb-browser
lastdb-browser
```

This starts the bridge on http://127.0.0.1:7666 and opens it; `--no-open` skips
the browser. From a checkout, `npm install && npm start` builds the UI and runs
the bridge, and `npm run dev` runs Vite on :7667 against the bridge on :7666 for
UI work.

## Development

`scripts/ci.sh` is the gate. This repository has no test suite.
