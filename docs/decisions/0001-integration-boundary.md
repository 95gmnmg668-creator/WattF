# ADR 0001: Integration boundary
Status: accepted architectural direction

Home Assistant is an optional adapter. Direct local adapters and optional cloud adapters implement the same capability-oriented contracts. Core and UI do not depend on Home Assistant entity schemas. This adds normalization work but avoids vendor/platform lock-in. Implement only one read-only adapter and a simulator initially; do not build speculative drivers.
