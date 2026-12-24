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

The URL hash holds the open database, schema, key and field, so a reload keeps
your place and the address can be copied as a link to a record. Key values appear
in that address, and so in browser history.

The footer logs every node request with its latency and response size.

## Cloud sync notices

A compatible node can include a local sync notice in the database list.
Browser keeps payment failures visible, including the earliest possible deletion date when available.
Select **Sync options** to copy a command for the owner to run in Terminal. Browser cannot run
those commands or access a payment account. Turning sync off replaces the warning with a
quiet **How to resume** option. Billing and existing deletion deadlines continue separately.

Browser refreshes the local notice on focus and once a minute while visible. A database-bound socket
or an older node may omit the notice. The owner can inspect the connected home with
`lastdb status`.

## Run

```bash
lastdb app install lastdb-browser
lastdb-browser
```

This starts the bridge on http://127.0.0.1:7666 and opens it; `--no-open` skips
the browser. From a checkout, `npm install && npm start` builds the UI and runs
the bridge, and `npm run dev` runs Vite on :7667 against the bridge on :7666 for
UI work.

| Variable | Default | Meaning |
|---|---|---|
| `LASTDB_SOCKET_PATH` | set by the app launcher | App socket. It takes precedence over an explicit owner socket so launched record reads retain their app context. |
| `LASTDB_SOCKET` | `$LASTDB_HOME/owner.sock`, or `~/.lastdb/owner.sock` | Explicit node socket when running the bridge directly. |
| `LASTDB_HOME` | `~/.lastdb` | Node home used for the direct-launch socket fallback. |
| `LASTDB_BROWSER_PORT` / `PORT` | `7666` | Preferred bridge port |

A second launch for the same socket and version reuses the running bridge. If the
port belongs to anything else, including a Browser on another socket, the new
bridge takes a free port and prints its address.

## SDK calls

Every node operation goes through `@lastdb/app-sdk` 7.9.0 (`connectApp`, the typed `client.databases*Action` methods, and `client.read`), with no path to `client.write`. The app declares app API version 6, and the bridge checks the node's `GET /app/v6/version` once and refuses a node that serves another app API version:

| Level | SDK call | Notes |
|---|---|---|
| 1 · Databases | `client.databasesListAction({ action: "list" })` | Databases on the node, with their current `role` and `may` permissions. |
| 1b · Grant settings | `client.databasesGrantsAction` / `databasesRelaysAction` / `databasesHeadsAction({ action, database })` | Folded signed member grants (`role`, `until_ms`, `period_ms`, `renew_until_ms`), public read (`any`), signed relays, and held stream heads when clicking a database's grant badge or permissions. |
| 2 · Schemas | `client.databasesSchemasAction({ action: "schemas", database, include_full: true })` + one `client.read({ reads })` (`kind: "key_list", limit: 1` per schema; the SDK splits the list) | All non-empty schemas on the selected database, including `record_keys`, field types, descriptions, and field hashes. |
| 3 · Keys (browse) | `client.read({ reads: [{ database, schema, kind: "key_list", limit, cursor }] })` | Cursor-paged primary key identities; reads no field values. |
| 3 · Keys (lookup) | `client.read({ reads: [{ database, schema, kind: "range", range: { kind: "all", hash }, via?, keys_only: true, limit, cursor }] })` | Cursor-paged primary or alternate-key lookup (`ReadByKey` / `ReadByRange`); returns keys, no field values. |
| 4 · Record | `client.read({ reads: [{ database, schema, kind: "key", key }] })` | Full record (`record`, `revision`, `created_by`, `updated_by`, `file`, `inline_file`) for one primary key. |
| 5 · Field | none | Reuses the field value and schema metadata already loaded. |

## Files & Origin Boundary

A field value that resolves to an existing local path offers *Open*, *Reveal in Finder*, and *Copy path*. Paths come out of the database and are treated as untrusted input: the bridge uses `execFile` with an argument array rather than a shell, and *Open* is offered only for text, data, PDF, image, audio and video extensions on files with no execute bit. Every other path (including files with no extension, and links whose target fails that check) is Reveal only. The local HTTP bridge binds to `127.0.0.1` only and enforces loopback `Host`, same-origin `Origin` / `Sec-Fetch-Site`, and `application/json` `POST` checks on `/db/*` so untrusted web origins cannot query the bridge or trigger file actions.

## Layout

```
server.mjs         read-only HTTP-to-socket bridge (/app/v6/x/databases + /app/v6/read + safe file stat/open)
src/api.js         one function per drill-down step; the hydration policy lives here
src/useAsync.js    load-on-open with a stale-response guard
src/components/    DatabaseList · SchemaList · KeyList · RecordPane · FieldPane · RequestLog
```

This repository has no test suite. The gate (`scripts/ci.sh`) runs `npm ci`, the security audit, the build, syntax checks, and source checks. The `app-preview` job opens the built UI against a generated `lastdb dev up --preset org` session with a local relay, on the newest stable LastDB release and on the newest nightly. Stable lane advisory until a stable LastDB with app API 6 ships; re-require it after that release. The nightly is a warning that does not block. It captures the writer, contributor, reader and direct-owner screens, then stops its bridges and deletes the session. Screenshots and logs stay in CI artifacts. Role, permission and socket correctness require manual review of those screens; the capture command waits only for the database list to appear.
