# Browser compatibility

Browser follows the [shared app versioning policy](https://github.com/EdgeVector/lastdb/blob/main/docs/app-versioning.md).
Its public contract remains experimental while the bridge routes and user
interface evolve. A breaking public change increments the 0.x minor version;
compatible fixes increment patch. Promotion to 1.0 requires a separate contract
and upgrade review.

The supported surface today is the `lastdb-browser` launcher, `--no-open` and
`--help`, its documented port/socket environment variables, and browsing
databases, schemas, keys, records, fields and actual permissions through the
local bridge. Browser owns no schemas or stored app records and requests read
access only. An app patch must preserve these permissions and existing LastDB
data. UI structure and bridge response shapes are not yet a stable 1.x API.

The app release is declared in `lastdb-app.json`, `package.json`, and both root
package entries in `package-lock.json`. It is independent of npm dependency
versions and LastDB's program/API version. The existing source gate runs
`python3 scripts/check-app-versioning.py`; the required preview job builds and
captures the actual UI on a disposable local-relay session for manual review.

Versions 0.2.3 and 0.2.4 add the documented compatibility policy and source check without
changing the launcher, bridge, schema declarations, permissions or dependency
minimums. Its app dependency map remains empty.
Version 0.2.4 carries the final shared source checker, which also refuses empty
dependency IDs. The native publisher already rejects invalid app IDs.
