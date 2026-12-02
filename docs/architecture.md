# Architecture

Status: initial proposal; technology choices require validation.

## Logical architecture
```mermaid
flowchart TD
  UI[Web UI] --> API[Local application API]
  API --> CORE[Application core]
  CORE --> STORE[Local storage]
  CORE --> PORT[Integration contracts]
  PORT --> HA[Home Assistant adapter]
  PORT --> LAN[Direct local adapters]
  PORT --> CLOUD[Optional cloud and tariff adapters]
```

A modular monolith is the proposed starting point. React/TypeScript and Python/FastAPI are candidates, not binding decisions. Evaluate SQLite and container deployment on local hardware. No mandatory external service or microservices.

## Boundaries
Frontend consumes normalized API data, never vendor credentials. Core owns device registry, capabilities, telemetry, commands and policy. Adapters implement discovery/configuration, state reads/subscriptions and optional commands; vendor models remain behind adapters. Local protocols may include HTTP, MQTT and Modbus where supported. Home Assistant uses its supported APIs. Cloud adapters are opt-in.

## Domain contracts
Device: stable internal ID, adapter/source identity, display metadata, capabilities. Capability: typed measurement or command, unit, range, access mode. Observation: timestamp, value, unit, quality/freshness, source. Command: ID, target, validated parameters, origin, expiry, status and observed confirmation. Distinguish accepted, failed, timed out and confirmed; never infer physical success from an HTTP acknowledgement. Deduplicate devices exposed by multiple adapters through explicit mapping; select a single authoritative control route.

Energy: distinguish power (W) from energy (Wh/kWh), cumulative counters from intervals, import from export. Store timestamps in UTC and display local time. Tariffs carry validity intervals, currency, taxes/fees assumptions and provenance; handle DST, missing data and negative prices.

## Security and safety
Local does not mean trusted. Authenticate users, authorize commands server-side, validate ranges, protect credentials outside source control, redact logs, restrict network exposure and use encrypted transport where appropriate. No automatic port forwarding. Do not commit household identifiers, tokens or real telemetry. Use synthetic fixtures. Read-only by default. Write capabilities require explicit enablement and verified device constraints. No bypass of equipment protections. Automation is opt-in, bounded, auditable and subject to manual override; fail safely on stale data, connectivity loss or conflicting commands. Avoid automatic retries for non-idempotent commands. Keep manufacturer controls usable independently.

## Reliability and tests
Adapter contract tests with simulated devices, timeout/reconnect tests, unit conversion and tariff boundary tests, command authorization and confirmation tests. Real hardware validation is required before enabling control. Backup/restore and migrations must be designed before persistent production use.

## Open decisions
Deployment target, authentication model, storage/retention, framework selection, integration availability and safe device-specific command semantics. Validate with a small read-only vertical slice before committing to a stack.
