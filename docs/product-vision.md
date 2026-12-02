# Product vision

Give households a clear view of energy flows and practical control of their devices, without requiring them to understand vendor-specific interfaces or automation syntax.

## Goals
- Understand consumption, generation, import/export and cost.
- View and control devices from a consistent interface, including direct local connections where supported.
- Use dynamic tariffs and available solar generation to inform decisions; later offer opt-in automation.
- Keep core functionality local, with optional cloud adapters where required.

## Initial use cases (candidates, not verified support)
HomeWizard P1 metering; SolarEdge generation and supported inverter controls; Daikin heat pump, hot water and air conditioning; Hue lighting; dishwasher status/control; dynamic electricity tariffs. Investigate actual model, firmware, API and permission requirements before claiming support.

## UX principles
Show freshness, connectivity, units, actual versus requested state and estimated versus measured costs. Never show an unsupported control. Explain automation decisions, provide manual override and avoid presenting speculative savings as measured results.

## Non-goals for v0.1
Replacing Home Assistant, universal device support, remote internet access, autonomous physical control or production-ready optimization.

## Shared household display
A calm, glanceable, configurable household screen, distinct from detailed device control and technical administration. Optional agenda and noticeboard widgets make the display useful to the whole household. Members can post short messages from a phone or browser; selected shared appointments can be displayed without exposing private calendars. These are future capabilities, not v0.1 requirements.
