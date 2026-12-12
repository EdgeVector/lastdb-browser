# LastDB Browser compatibility contract

LastDB Browser is a stable `1.x` app. Its release follows the [common LastDB app versioning policy](https://github.com/EdgeVector/lastdb/blob/main/docs/app-versioning.md).

A `stable` registry channel is a distribution lane; the declared `stable` stage in `app-versioning.json` and `1.x` SemVer define the compatibility promise below.

## Supported public contract

- **CLI launcher (`lastdb-browser`)**:
  - Options: `--no-open`, `--help` (`-h`), and `--version` (`-V`), plus non-zero exit (`2`) on unknown flags.
  - Environment variables: `LASTDB_SOCKET_PATH` (managed app socket precedence), `LASTDB_SOCKET` (explicit socket override), `LASTDB_HOME` (direct fallback home), `LASTDB_APP` (`X-LastDB-App` header on the app socket), and `LASTDB_BROWSER_PORT` / `PORT` (loopback listen port, default `7666`).
- **Permissions and data preservation**:
  - Browser owns **no** schemas (`"schemas": []`) and writes **no** records (`"write": []`), requesting read access (`"read": "*"`) and the `"databases"` extension (`"extensions": ["databases"]`) only.
  - Compatible `1.x` minor and patch releases preserve existing LastDB node data untouched and do not broaden required write grants.
- **Interactive node browsing and local bridge boundary**:
  - Five-stage read-only inspection (`databases -> schemas -> keys -> record -> field`) over `@lastdb/app-sdk` (`client.databases` and `client.read`), surfacing each database's current role and effective `may` permissions.
  - Loopback-only HTTP bridge (`127.0.0.1`) enforcing trusted loopback `Host` headers, same-origin `Origin` / `Sec-Fetch-Site` checks on `/db/*`, `Content-Type: application/json` on `POST` routes, and non-executable local file reveal/open safeguards.

Internal React component structure, visual styling tokens, and `/db/*` browser-to-bridge JSON shapes between the bundled SPA and bundled `server.mjs` evolve together inside each shipped release and are not an external cross-version library API.

Breaking a supported launcher command, flag, environment variable, or read-only permission boundary requires a major release (`2.0.0`). Compatible feature additions increment minor (`1.MINOR.0`); compatible fixes, UI refinements, documentation, and release tooling increment patch (`1.MINOR.PATCH`).

## Version sources and release evidence

`lastdb-app.json`, `package.json`, and both root package entries in `package-lock.json` declare the app release version; runtime `lastdb-browser --version` reads `package.json`. `scripts/check-app-versioning.py` verifies source alignment in the required CI gate, while the `app-preview` job installs and captures the built app across `writer`, `contributor`, `reader`, and direct `owner` nodes on an isolated local-relay session. Stable lane advisory until a stable LastDB with app API 2 ships; re-require it after that release.
