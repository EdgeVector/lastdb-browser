# LastDB Browser compatibility contract

LastDB Browser is a stable app, now `5.x` on app API 6. Release `3.0.0` moved it to LastDB app API 3 (`@lastdb/app-sdk` 3.0.0); it runs only on a LastDB that serves app API 3. `2.x` stays listed for app API 2 nodes and `1.x` for app API 1 nodes. Its release follows the [common LastDB app versioning policy](https://github.com/EdgeVector/lastdb/blob/main/docs/app-versioning.md).

A `stable` registry channel is a distribution lane; the declared `stable` stage in `app-versioning.json` and SemVer define the compatibility promise below.

## Supported public contract

- **CLI launcher (`lastdb-browser`)**:
  - Options: `--no-open`, `--help` (`-h`), and `--version` (`-V`), plus non-zero exit (`2`) on unknown flags.
  - Environment variables: `LASTDB_SOCKET_PATH` (managed app socket precedence), `LASTDB_SOCKET` (explicit socket override), `LASTDB_HOME` (direct fallback home), and `LASTDB_BROWSER_PORT` / `PORT` (preferred loopback listen port, default `7666`).
- **Permissions and data preservation**:
  - Browser owns **no** schemas (`"schemas": []`) and writes **no** records (`"write": []`), requesting read access (`"read": "*"`) and the `"databases"` extension (`"extensions": ["databases"]`) only.
  - Compatible minor and patch releases preserve existing LastDB node data untouched and do not broaden required write grants.
- **Interactive node browsing and local bridge boundary**:
  - Five-stage read-only inspection (`databases -> schemas -> keys -> record -> field`) over `@lastdb/app-sdk` (`client.databases` and `client.read`), surfacing each database's current role and effective `may` permissions.
  - Loopback-only HTTP bridge (`127.0.0.1`) enforcing trusted loopback `Host` headers, same-origin `Origin` / `Sec-Fetch-Site` checks on `/db/*`, `Content-Type: application/json` on `POST` routes, and non-executable local file reveal/open safeguards.

Internal React component structure, visual styling tokens, and `/db/*` browser-to-bridge JSON shapes between the bundled SPA and bundled `server.mjs` evolve together inside each shipped release and are not an external cross-version library API.

The bridge always sends `X-LastDB-App: lastdb-browser`; `LASTDB_APP` does not change it.

Breaking a supported launcher command, flag, environment variable, or read-only permission boundary, or moving to another LastDB app API version, requires a major release. Compatible feature additions increment minor (`MAJOR.MINOR.0`); compatible fixes, UI refinements, documentation, and release tooling increment patch (`MAJOR.MINOR.PATCH`).

## Version sources and release evidence

`lastdb-app.json`, `package.json`, and both root package entries in `package-lock.json` declare the app release version; runtime `lastdb-browser --version` reads `package.json`. `scripts/check-app-versioning.py` verifies source alignment in the required CI gate, while the `app-preview` job installs and captures the built app across `writer`, `contributor`, `reader`, and direct `owner` nodes on an isolated local-relay session. Stable lane advisory until a stable LastDB with app API 6 ships; re-require it after that release.

## 4.0.0

This release requires LastDB app API 5. Nodes on earlier app APIs must use the previous compatible release.

## 5.0.0

This version requires LastDB App API 6 and pins SDK 7.9.0.
Keep the previous releases available to older nodes. Preserve existing
record keys, field types and data when qualifying an upgrade.

## 5.1.0

Show optional sync notices from the database list on App API 6 sockets without a database binding.
The owner can copy management commands. Browser retains its read-only permissions.

## 5.2.0

Keyed lookups are paged, read keys only and show when there are more results. The URL hash keeps the open selection.
A second launch reuses a running bridge for the same socket and version, or takes a free port.
*Open* is limited to display file types with no execute bit; *Reveal* works for every path.
Requirements and permissions are unchanged.
