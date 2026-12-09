---
name: lastdb-browser-check-sharing
description: "Inspect a LastDB database's share role, permissions, member grants, relays, and stream heads in LastDB Browser."
---

# Check sharing

Open `lastdb-browser`, select the exact database, and read its grant badge and available permissions. Open the grant details to inspect the signed member grants, relays, and held stream heads. Check the displayed role and grant end against the intended access.

The footer shows request latency and response size. Use it to distinguish a failed read from an empty result. On two nodes, compare the same database ID and a known record key to answer whether both have the same data. A grant establishes permission. The record read establishes what this node has loaded.
