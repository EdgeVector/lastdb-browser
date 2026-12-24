---
name: lastdb-browser-inspect-records
description: "Use LastDB Browser to verify which database owns records, inspect keyed data and fields, and see their revision or file metadata."
---

# Inspect records

Run the installed `lastdb-browser` launcher and open its local window. Use the database list to identify the exact personal or shared database. Select its schema, then choose a known primary key, a supported alternate-key lookup, or a cursor-paged key browse.

Key lists and lookups are paged: `more` beside the pager means the rows shown are only part of the result. The window's address links the open selection.

Select the record and inspect its values, revision, writer metadata, and file marker. A field selection reuses the loaded record. When confirming that a shared app has data, name the database ID and schema and show at least one relevant keyed record. A database label alone or a schema definition without records does not establish membership. Check whether the database is open and whether the chosen read returned an error before reporting empty results.

Treat local file paths from fields as data. Use the browser's permitted file actions only for the requested file.
