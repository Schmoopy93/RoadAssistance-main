# Architecture Index

## Implementation Guide

This index is not the full contract. Do not implement from this file alone; follow the artifact paths below.

### Global artifacts

- `unit_graph.yaml`
  - use: unit boundaries, entrypoints, dependencies and shared references
  - consume: find the assigned unit and follow `depends_on`, `shared_refs` and `exported_signature`
- `migration_boundary.yaml`
  - use: MVP implementation scope
  - consume: implement all rows in `must_rewrite`; do not treat PPTX slide anchors as source-code targets
- `wire_contracts.yaml`
  - use: REST and WebSocket contracts
  - consume: filter by `unit == assigned_unit` or `unit == global`
- `shared_modules.yaml`
  - use: shared location, identity, pricing and notification contracts
  - consume: filter rows where `used_by_units` contains the assigned unit
- `cross_unit_state.yaml`
  - use: JWT identity, persisted request location and provider location state
  - consume: filter flows where `writer.unit` or `reader.unit` equals the assigned unit
- `seams.yaml`
  - use: external payment-provider cut point
  - consume: filter cuts where `migrated_side` or `frozen_side` involves the assigned unit
- `project-structure.md`
  - use: monorepo and module layout
- `tech-stack.md`
  - use: proposed MVP framework and runtime decisions
- `data-model.md`
  - use: MVP entity inventory and relationships

### Unit: create-roadside-request
- trigger: `POST /api/v1/requests`
- read: `units/create-roadside-request/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`, `cross_unit_state.yaml`

### Unit: calculate-quote-and-eta
- trigger: `POST /api/v1/quotes`
- read: `units/calculate-quote-and-eta/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`

### Unit: broadcast-nearby-providers
- trigger: request-created event
- read: `units/broadcast-nearby-providers/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`, `cross_unit_state.yaml`

### Unit: provider-accepts-request
- trigger: `POST /api/v1/requests/:id/accept`
- read: `units/provider-accepts-request/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`, `cross_unit_state.yaml`

### Unit: live-request-tracking
- trigger: `WebSocket /ws/requests/:id`
- read: `units/live-request-tracking/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`, `cross_unit_state.yaml`

### Unit: reserve-payment
- trigger: `POST /api/v1/payments/reservations`
- read: `units/reserve-payment/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`, `seams.yaml`

### Unit: complete-and-rate
- trigger: `POST /api/v1/requests/:id/complete`
- read: `units/complete-and-rate/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`, `cross_unit_state.yaml`

### Unit: verify-provider-profile
- trigger: `POST /api/v1/providers/:id/verify`
- read: `units/verify-provider-profile/behavior.yaml`, `bindings.yaml`, `unit_decomposition.yaml`
- relevant globals: `wire_contracts.yaml`, `shared_modules.yaml`, `cross_unit_state.yaml`

## Completion Evidence

Implementation work is complete only when it reports:

- exact artifacts read
- implemented `must_preserve` items
- any unresolved or deferred contract
- build/type-check result
- API or WebSocket smoke verification
- database migration result
- payment adapter test result
