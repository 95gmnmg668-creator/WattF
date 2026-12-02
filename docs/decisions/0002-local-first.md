# ADR 0002: Local-first and safe control
Status: accepted architectural direction

Run core services and store configuration locally. Prefer supported local interfaces; cloud integrations are explicit and optional. Read-only is the default. Device control and automation are later features with validated constraints, authorization, confirmation, audit and manual override. Local networking alone is not a security boundary.
