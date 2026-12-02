# Roadmap (proposed)

- v0.1 Foundation: review architecture, select stack/deployment, define contracts, synthetic adapter and one read-only integration, local UI vertical slice, CI and tests.
- v0.2 Energy: normalized telemetry, history, import/export, tariff data and cost estimates.
- v0.3 Control: explicit manual controls for verified capabilities, command confirmation and safety checks.
- v0.4 Direct local integrations: validate and add supported device adapters independently of Home Assistant.
- v0.5 Optimization: recommendations first, then opt-in bounded automation after hardware validation.

Release numbers and ordering are provisional; no dates or hardware compatibility promises.

## Optional future household features (unscheduled)
- Minimal configurable kiosk/display mode, separate from management UI; account for this boundary in foundation design without requiring a complete kiosk implementation in v0.1.
- Shared calendar widget and optional calendar adapters.
- Local household noticeboard with authorized posting, pinning and expiry.
These are not release gates for v0.1; prioritize after the foundation is validated.
