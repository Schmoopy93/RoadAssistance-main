# Commercial Development Plan: PomoćNaPutu

**Date**: 2026-12-14 | **Spec**: spec.md  
**Delivery model**: one independently verifiable component at a time; no phase is considered production-ready from a demo-only success path.

## Summary

The current codebase is a runnable prototype, not a commercial service. The API currently stores records in process memory, uses demo identities and a fixed PIN, and does not authenticate operator or tracking actions. This plan first replaces those prototype assumptions with durable storage, identity and access control. It then delivers the customer, provider, dispatch, tracking, payment and operator components as separate tested slices, followed by production operations and release gates.

Build a Serbia-first commercial service, initially scoped to one approved pilot area. Keep the existing Expo mobile, React/Vite web and Express/Socket.IO API unless a measured requirement justifies changing them. Use a PostgreSQL-backed modular monolith; add Redis only for shared provider presence, WebSocket fanout or distributed coordination needed by the selected deployment.

## Technical Context

**Language/Version**: TypeScript; pin a supported Node.js LTS version in `.nvmrc`/`engines` after confirming hosting support  
**Primary Dependencies**: Expo/React Native, React/Vite, Express, Socket.IO, Zod; Prisma ORM proposed for PostgreSQL  
**Storage**: PostgreSQL with migrations; private object storage for provider documents; Redis for cross-instance presence/fanout if required  
**Testing**: unit/domain tests, API contract tests, database integration tests, WebSocket authorization tests, browser/mobile journey tests, and payment-provider sandbox tests  
**Target Platform**: iOS, Android, responsive web, operator web console; separate staging and production environments  
**Performance Goals**: customer can submit a request in under 30 seconds; provider confirmation target below 30 seconds where pilot coverage permits; precise SLA and availability target must be approved before public launch  
**Constraints**: Serbia-first commercial/payment eligibility; no raw card storage; explicit authorization for location and operator actions; no secrets in source control; preserve transparent fixed quotes

## Constitution Check

- Fixed price and ETA shown before confirmation: PASS — customer journey retains quote confirmation.
- First eligible verified provider wins: PASS — database-level conditional assignment, not process-local assumptions.
- Capture only after valid completion PIN: PASS — generated, expiring, hashed PIN plus payment-provider-confirmed state.
- Personal and location data protected: PASS — authentication, role/resource checks, data minimization, retention rules and access tests are release gates.
- Modular monolith first: PASS — modules remain in one deployable API until measured scaling requirements justify extraction.
- Shared API for web and mobile: PASS — versioned contracts and shared validation/types.
- Secrets are externalized: PASS — environment/secret manager only; CI secret scanning.
- Auditable, idempotent financial changes: PASS — provider event deduplication, idempotency keys and append-only audit events.
- Business/legal decisions are explicit: PASS — payment, cancellation, provider terms, privacy, tax/invoicing and insurance are launch gates, not engineering assumptions.

## Applied Guidelines

- No framework migration guideline applies. This is productionization of a greenfield prototype.
- Follow the architecture artifacts in `architecture_index.md`, `unit_graph.yaml`, `wire_contracts.yaml`, the per-unit behavior/bindings files, `data-model.md` and `seams.yaml`.

## Component Delivery Rules

Each component is delivered in this order: contract and data model → implementation → focused tests → integration with the prior component → operational/UX evidence. A component is done only when:

1. its acceptance criteria and failure paths pass automated tests;
2. access controls are tested for both allowed and denied actors;
3. its data and state changes survive restart where persistence is required;
4. logs/metrics identify failures without logging secrets, payment data or unnecessary precise location;
5. the full workspace build and relevant regression suite pass.

## Implementation Steps

### Phase 0: Commercial decisions and pilot definition

#### Step 0.1: Confirm pilot operating rules
- **Requirements**: REQ-002, REQ-003, REQ-004, REQ-005, REQ-017, REQ-022
- **Design inputs**: `spec.md`, `data-model.md`, `wire_contracts.yaml`
- **Description**: Document pilot city/service area, supported categories, price/quote validity, dispatch radius, service hours, no-provider behavior, customer/provider cancellation rules, fees/commission, refund rules, support hours, retention periods and customer/provider agreements. Product and legal/business owners approve the rulebook before those values become production configuration.

#### Step 0.2: Select payment and settlement model
- **Requirements**: REQ-016, REQ-017
- **Design inputs**: `seams.yaml`, `wire_contracts.yaml`
- **Description**: Create a provider decision matrix and obtain an explicit business choice for who is merchant of record, whether the platform collects then settles or providers charge customers directly, Serbian merchant eligibility, RSD support, pre-authorization/capture, cancellation/refund, Apple Pay/Google Pay, webhook signatures, dispute handling and payouts. Do not select Stripe or implement production payment calls until the chosen provider confirms the needed capabilities and legal model.

### Phase 1: Secure, durable application foundation

#### Step 1.1: Establish production configuration and API module boundaries
- **Requirements**: REQ-012, REQ-020, REQ-023, REQ-024
- **Design inputs**: `project-structure.md`, `tech-stack.md`, `architecture_index.md`
- **Description**: Split the API's single `apps/api/src/index.ts` into route, domain, persistence and integration modules. Validate environment configuration at startup, separate staging/production configuration and fail startup on missing mandatory settings. Restrict CORS, request body size, security headers, error serialization and health/readiness endpoints.

#### Step 1.2: Persist core business data
- **Requirements**: REQ-014, REQ-019, REQ-021
- **Design inputs**: `data-model.md`
- **Description**: Add PostgreSQL, Prisma schema, repeatable migrations and repository interfaces for users, providers, requests, offers/assignments, locations, reservations, payment events, ratings, provider documents and audit events. Replace in-memory maps without changing public API contracts. Add transaction boundaries and database constraints for unique/idempotent state transitions.

#### Step 1.3: Add identity and authorization
- **Requirements**: REQ-013, REQ-023
- **Design inputs**: `shared_modules.yaml` identity context and `cross_unit_state.yaml`
- **Description**: Select and integrate a phone/email identity provider or implement a reviewed OTP adapter. Add customer, provider, operator and admin roles; enforce resource-level access on every REST route and Socket.IO event. Guest requests must have a verified contact before paid dispatch. Remove demo identities and open verification routes.

#### Step 1.4: Add security baseline and audit trail
- **Requirements**: REQ-019, REQ-020, REQ-022, REQ-023
- **Design inputs**: constitution, architecture contracts
- **Description**: Add rate limiting, input validation, CSRF/session strategy for web, secure mobile token storage, secret scanning, dependency scanning, redacted structured logs and append-only audit records for operator, verification and financial actions. Define least-privilege access and incident logging.

### Phase 2: Customer request and quote component

#### Step 2.1: Make categories and pricing governed configuration
- **Requirements**: REQ-002, REQ-003, REQ-004
- **Design inputs**: `units/calculate-quote-and-eta/behavior.yaml`, `wire_contracts.yaml`
- **Description**: Replace string-substring pricing with typed service categories, explicit provider type, configurable tariffs, service-area rules, quote expiry and versioned price calculations. Persist the quoted price/version on the request so later configuration changes cannot alter an accepted quote.

#### Step 2.2: Complete customer identity and location UX
- **Requirements**: REQ-001, REQ-013, REQ-022
- **Design inputs**: `units/create-roadside-request/behavior.yaml`, `apps/mobile/App.tsx`, `apps/web/src/App.tsx`
- **Description**: Implement phone verification/guest continuity, location permission states, stale/poor-accuracy handling and manual address/pin fallback. Explain location use before collecting it and avoid retaining high-frequency location beyond the approved purpose.

#### Step 2.3: Implement durable request lifecycle
- **Requirements**: REQ-001, REQ-002, REQ-014, REQ-017
- **Design inputs**: create-request and quote contracts
- **Description**: Implement request creation, quote acceptance, customer status/history, idempotent submission, expiry and cancellation. Define valid state transitions centrally and reject invalid transitions with stable error contracts.

#### Step 2.4: Verify customer journey
- **Requirements**: REQ-001, REQ-002, REQ-012
- **Design inputs**: customer scenarios in `spec.md`
- **Description**: Add API/database tests and browser/mobile journey tests for location denial, manual location, fixed-price confirmation, duplicate submission, API timeout/retry and request history.

### Phase 3: Commercial payment authorization component

#### Step 3.1: Implement the selected payment-provider authorization adapter
- **Requirements**: REQ-008, REQ-016, REQ-023
- **Design inputs**: `units/reserve-payment/behavior.yaml`, `seams.yaml`
- **Description**: After Phase 0 provider and settlement decisions are approved, implement sandbox tokenization and authorization/void operations. Dispatch MUST NOT begin unless authorization is confirmed. Never receive or persist raw PAN/CVV.

#### Step 3.2: Reconcile authorization events and cancellation outcomes
- **Requirements**: REQ-016, REQ-017, REQ-019, REQ-020
- **Design inputs**: payment contracts and cancellation rules
- **Description**: Deduplicate signed callbacks, reconcile unknown/time-out states, void/refund on eligible cancellation and expose unresolved financial exceptions to operators. If marketplace payouts apply, implement only after provider and legal confirmation.

#### Step 3.3: Verify payment authorization before dispatch
- **Requirements**: REQ-008, REQ-016, REQ-017
- **Design inputs**: approved PSP sandbox and cancellation policy
- **Description**: Test approved/declined/timeout/duplicate callbacks, void/refund and restart recovery. Prove an unauthorized or unknown payment state cannot emit a provider broadcast and no financial action occurs twice.

### Phase 4: Provider onboarding and dispatch component

#### Step 4.1: Build provider onboarding and verification
- **Requirements**: REQ-010, REQ-015, REQ-018, REQ-019
- **Design inputs**: `units/verify-provider-profile/behavior.yaml`, provider data entities
- **Description**: Implement provider profile, skills, service radius, availability, private document uploads and review states. Only authorized operators may approve/reject; record reason, reviewer and timestamp. Store document references in private object storage, not a public directory.

#### Step 4.2: Build provider work interface
- **Requirements**: REQ-005, REQ-006, REQ-012, REQ-015
- **Design inputs**: provider acceptance and broadcast contracts
- **Description**: Deliver provider login, online/offline availability, incoming offers, quote/distance/ETA details, accept/decline and work status screens across the selected provider client. Require verified status before online dispatch.

#### Step 4.3: Implement reliable matching and assignment
- **Requirements**: REQ-005, REQ-006, REQ-014, REQ-020
- **Design inputs**: `units/broadcast-nearby-providers/behavior.yaml`, `units/provider-accepts-request/behavior.yaml`
- **Description**: Query eligible providers by configured geography, skills, radius and availability. Persist offers and expiry; require confirmed payment authorization before broadcasting. Use a database conditional update/transaction so concurrent acceptances produce exactly one assignment. Use a transactional outbox/retryable worker for dispatch notifications.

#### Step 4.4: Verify dispatch and failure recovery
- **Requirements**: REQ-005, REQ-006, REQ-020
- **Design inputs**: no-provider and timeout edge cases
- **Description**: Test duplicate delivery, simultaneous acceptance, provider disconnect, worker restart, no eligible provider, offer expiry and retry without duplicate assignment. Add operator-visible delivery/dispatch failure records.

### Phase 5: Live arrival and service completion component

#### Step 5.1: Secure live location and ETA
- **Requirements**: REQ-007, REQ-013, REQ-022, REQ-023
- **Design inputs**: `units/live-request-tracking/behavior.yaml`, `cross_unit_state.yaml`
- **Description**: Authenticate Socket.IO connections and authorize subscription/publication against request membership and provider assignment. Validate location payloads, rate-limit updates, mark stale data and deliver only the minimum fields required to customer/provider.

#### Step 5.2: Add map and arrival states
- **Requirements**: REQ-007, REQ-012, REQ-020, REQ-022
- **Design inputs**: mobile/web request journeys
- **Description**: Add map provider adapter, route/ETA updates, connection state and manual fallback. Select the mapping provider after checking coverage, pricing, data terms and mobile SDK requirements for the pilot area.

#### Step 5.3: Implement secure service completion and payment capture
- **Requirements**: REQ-009, REQ-014, REQ-016, REQ-019
- **Design inputs**: `units/complete-and-rate/behavior.yaml`
- **Description**: Generate a per-request cryptographically random PIN, store only a protected representation, apply expiry/attempt limits, authorize the customer/provider completion action and atomically finalize the service. Capture only after valid completion, reconcile provider-confirmed capture and remove the prototype PIN `1234`.

### Phase 6: Operator, support and trust component

#### Step 6.1: Build operator console
- **Requirements**: REQ-018, REQ-019, REQ-020
- **Design inputs**: `apps/admin/`, audit and support scenarios
- **Description**: Add separate operator web app for provider review, request lookup, dispatch exceptions, cancellation/refund review and support notes. Enforce least privilege, step-up confirmation for financial actions and audit every consequential action.

#### Step 6.2: Add ratings, complaints and customer communication
- **Requirements**: REQ-011, REQ-018, REQ-019, REQ-020
- **Design inputs**: rating entity and pilot support policy
- **Description**: Add one rating per eligible party/request, moderation/reporting, request notifications and support contact paths. Prevent ratings before completion and provide an operator workflow for disputed or abusive content.

### Phase 7: Production readiness and launch gates

#### Step 7.1: Build deployment, secrets and database operations
- **Requirements**: REQ-014, REQ-020, REQ-021, REQ-024
- **Design inputs**: hosting target and operations requirements
- **Description**: Provision staging/production environments, TLS, managed secrets, migration procedure, automated encrypted backups and a documented restore rehearsal. Add deployment rollback and service health/readiness checks.

#### Step 7.2: Observability, reliability and security validation
- **Requirements**: REQ-020, REQ-021, REQ-023, REQ-024
- **Design inputs**: operational runbooks and security review
- **Description**: Add request correlation IDs, queue/payment/dispatch metrics, actionable alerts, dependency/image scanning, penetration test remediation, load tests against agreed pilot volume, incident response and data breach escalation runbooks.

#### Step 7.3: Privacy and commercial launch approval
- **Requirements**: REQ-015, REQ-016, REQ-017, REQ-022, REQ-024
- **Design inputs**: approved legal/business rulebook
- **Description**: Confirm privacy notice/consent, retention/deletion process, customer and provider terms, cancellation/refund policy, taxes/invoicing, insurance/liability and payment provider contract with qualified owners. Conduct app-store submission and pilot go/no-go review. No public launch while a gate is unsigned.

## Project Structure

```text
apps/
  api/src/
    modules/{auth,customers,providers,requests,pricing,dispatch,tracking,payments,ratings,admin}/
    infrastructure/{database,logging,notifications,payments,storage}/
  web/src/
  mobile/
  admin/
packages/
  shared/
  config/
  test-utils/
prisma/
  schema.prisma
  migrations/
infrastructure/
  local/
  staging/
  production/
.github/workflows/
```

## Testing Strategy

- **appType**: mixed REST API, real-time service, browser SPA, native mobile and operator console
- **Critical user journeys**:
  1. customer verifies contact, selects category/location, receives a fixed quote and submits once;
  2. only an approved provider receives and accepts a matching offer;
  3. customer sees authorized live arrival updates and denied users cannot subscribe;
  4. payment authorizes, invalid PIN cannot complete/capture, valid completion captures at most once;
  5. eligible cancellation releases/refunds funds and leaves an auditable operator trail.
- **primaryValidationStack**: Node test runner/Vitest, PostgreSQL integration tests, Socket.IO integration tests, Playwright browser journeys and Expo device/simulator smoke tests
- **fallbackMatrix**:
  - `infra-tier`: PostgreSQL/Redis service containers → local Docker Compose. In-memory substitutes are allowed only for unit tests, never acceptance tests.
  - `browser-tier`: Playwright browser → manual browser smoke test with recorded evidence if browser tooling is unavailable.
  - `mobile-tier`: iOS/Android simulator or device → Expo web export for layout smoke only; web export does not certify native GPS/push behavior.
- **Environment requirements**: supported Node LTS, PostgreSQL, Redis if multi-instance real-time is enabled, payment sandbox account, object storage sandbox, browser and mobile simulator/device, staging secrets
- **knownGaps**: local mocks do not validate acquirer settlement, production SMS deliverability, app-store approval, real GPS accuracy or legal compliance.
- **Test data strategy**: isolated database schema/tenant per suite, synthetic accounts and GPS coordinates, sandbox payment methods, deterministic cleanup; never use real customer/provider documents.
- **Acceptance criteria**: each component's allowed and denied paths pass; business data survives restart; concurrency/idempotency tests pass; no critical/high unresolved security findings; restore rehearsal meets the approved recovery objective.
- **Validation review expectations**: architecture/contract review, security review, payment reconciliation review, operator runbook review and explicit business/legal launch sign-off.

## Open Decisions and Gates

1. Payment provider, merchant-of-record and provider settlement/payout model: must be decided before Phase 5.
2. Pilot city, operational hours, service categories, pricing/fees, cancellation/refund policy and service SLA: must be approved before enabling public requests.
3. Identity/OTP and mapping providers: select against regional support, cost, privacy terms and operational fallback before integration.
4. Legal, insurance, tax/invoicing and data-retention requirements: qualified local review required; this plan is not legal advice.
5. Hosting region, availability target, recovery point/time objectives and pilot capacity: set before production provisioning.

## Component Completion Gate

Do not begin the next component until the current component has: approved contract, persistence/migration where needed, access-control tests, failure/retry behavior, end-to-end evidence, monitoring/runbook notes and a passing full build/regression suite. Phase 7 remains a hard launch gate, not optional polish.

## Executable Task Breakdown

Tasks are intentionally ordered by component dependency. Payment integration is blocked until T002 has a written business/provider approval; production launch is blocked until all Phase 7 gates pass.

### Phase 0: Decisions

- [ ] T001 [Plan:0.1] Record pilot area, service categories, tariff/fee rules, service hours, dispatch radius, cancellation/refund policy and support ownership in `.github/modernize/rearchitecture/artifacts/decisions/pilot-operations.md`.
- [ ] T002 [Plan:0.2] Create a payment/settlement provider decision matrix in `.github/modernize/rearchitecture/artifacts/decisions/payment-provider.md`; record business/legal approval before production integration.

### Phase 1: Secure foundation

- [x] T003 [Plan:1.1] Split `apps/api/src/index.ts` into `apps/api/src/modules/` and `apps/api/src/infrastructure/` while preserving existing route contracts [Source: apps/api/src/index.ts].
- [x] T004 [Plan:1.1] Add validated runtime configuration, Node version pin, production CORS/security headers, readiness checks and CI build/test workflow in `apps/api/src/config/`, `.nvmrc` and `.github/workflows/`.
- [x] T005 [Plan:1.2] Define PostgreSQL Prisma models and first migration in `prisma/schema.prisma` and `prisma/migrations/`.
- [x] T006 [Plan:1.2] Add repositories and transactional state changes under `apps/api/src/infrastructure/database/` and replace demo Maps in API modules [Source: apps/api/src/index.ts].
- [ ] T007 [Plan:1.3] Implement an identity/OTP adapter and token/session lifecycle in `apps/api/src/modules/auth/`.
- [ ] T008 [Plan:1.3] Add customer/provider/operator/admin role and request-resource authorization middleware in `apps/api/src/modules/auth/` and cover every protected route.
- [ ] T009 [Plan:1.4] Add request throttling, input-size limits, secure headers, restricted CORS and abuse tests in `apps/api/src/infrastructure/security/`.
- [ ] T010 [Plan:1.4] Add redacted structured logging and append-only audit event writes in `apps/api/src/infrastructure/observability/` and `apps/api/src/modules/audit/`.

### Phase 2: Customer request component [US1]

- [ ] T011 [US1] [Plan:2.1] Replace substring-based quote selection with typed category and tariff configuration in `packages/shared/src/pricing/catalog.ts` [Source: packages/shared/src/index.ts].
- [ ] T012 [US1] [Plan:2.1] Persist quote version, expiry and immutable quoted amount in `apps/api/src/modules/pricing/` and `apps/api/src/modules/requests/`.
- [ ] T013 [US1] [Plan:2.2] Add mobile location permission states, manual location fallback and privacy copy in `apps/mobile/App.tsx`.
- [ ] T014 [US1] [Plan:2.2] Add web location denial/stale-location handling and manual location fallback in `apps/web/src/App.tsx`.
- [ ] T015 [US1] [Plan:2.3] Implement validated request lifecycle, expiry, idempotent submission and policy-driven cancellation in `apps/api/src/modules/requests/`.
- [ ] T016 [US1] [Plan:2.4] Add PostgreSQL/API tests for quote snapshot, request creation, retries, invalid transitions and cancellation in `apps/api/test/`.
- [ ] T017 [US1] [Plan:2.4] Add browser and mobile journey tests for quote confirmation, GPS denial and request status in `apps/web/src/` and `apps/mobile/`.

### Phase 3: Commercial payment authorization component [US4]

- [ ] T018 [US4] [Plan:3.1] After approved T002, implement the selected PSP sandbox adapter for tokenized authorization and void in `apps/api/src/infrastructure/payments/`.
- [ ] T019 [US4] [Plan:3.2] Add signed webhook handling, idempotency, authorization reconciliation and policy-based cancellation outcomes in `apps/api/src/modules/payments/`.
- [ ] T020 [US4] [Plan:3.3] Add payment sandbox integration tests proving declines/timeouts cannot broadcast and duplicate callbacks cannot repeat financial actions in `apps/api/test/payments/`.

### Phase 4: Provider onboarding and dispatch components [US2]

- [ ] T021 [US2] [Plan:4.1] Implement provider profile, private document metadata, onboarding states and review endpoints in `apps/api/src/modules/providers/`.
- [ ] T022 [US2] [Plan:4.1] Add operator verification UI, approval/rejection reasons and audit history in `apps/admin/src/`.
- [ ] T023 [US2] [Plan:4.2] Implement provider sign-in, availability, incoming offers and accept/decline screens in the selected provider client.
- [ ] T024 [US2] [Plan:4.3] Implement geospatial eligible-provider search and persisted offers in `apps/api/src/modules/dispatch/`.
- [ ] T025 [US2] [Plan:4.3] Implement database-atomic first-accept assignment and transactional outbox delivery gated on confirmed payment authorization in `apps/api/src/modules/dispatch/` and `apps/api/src/infrastructure/notifications/`.
- [ ] T026 [US2] [Plan:4.4] Add concurrent-acceptance, retry, expiry, provider-offline and no-provider integration tests in `apps/api/test/`.

### Phase 5: Live arrival and service completion components [US3, US4]

- [ ] T027 [US3] [Plan:5.1] Authenticate Socket.IO and enforce assigned-customer/provider resource authorization in `apps/api/src/modules/tracking/` [Source: apps/api/src/index.ts].
- [ ] T028 [US3] [Plan:5.1] Validate location update payloads, rate-limit updates and mark stale positions in `apps/api/src/modules/tracking/`.
- [ ] T029 [US3] [Plan:5.2] Select a map provider and implement map/ETA adapter with reconnect and manual fallback in `apps/mobile/` and `apps/web/src/`.
- [ ] T030 [US4] [Plan:5.3] Generate secure per-request completion PINs with expiry, attempt limit and protected storage in `apps/api/src/modules/requests/`.
- [ ] T031 [US4] [Plan:5.3] Implement authorized atomic completion, payment capture and audit events, removing the demo PIN from `apps/api/src/modules/requests/` [Source: apps/api/src/index.ts].

### Phase 6: Operator and trust components [US5]

- [ ] T032 [US5] [Plan:6.1] Create a separate operator console workspace and protected request/provider/payment exception screens in `apps/admin/`.
- [ ] T033 [US5] [Plan:6.1] Add audited operator actions, least-privilege role policies and step-up confirmation for refunds in `apps/api/src/modules/admin/`.
- [ ] T034 [US5] [Plan:6.2] Implement completed-request ratings, abuse reporting and support communications in `apps/api/src/modules/ratings/` and customer/provider clients.

### Phase 7: Production release gates

- [ ] T035 [Plan:7.1] Provision staging/production configuration, managed secrets, database migration workflow and encrypted backup/restore runbook in `infrastructure/`.
- [ ] T036 [Plan:7.2] Add dashboards, actionable alerts, dependency/security checks, load/security test evidence and incident runbooks in `.github/workflows/` and `infrastructure/`.
- [ ] T037 [Plan:7.3] Complete privacy/retention, customer/provider terms, payment/tax/insurance review and app-store/pilot go-no-go checklist in `.github/modernize/rearchitecture/artifacts/launch-readiness.md`.

## Requirement Mapping

| REQ ID | Description | Plan Items | Implementation Evidence |
|--------|-------------|-------------|-------------------------|
| REQ-001 | Create a roadside request | 2.2, 2.3, 2.4 | `apps/api/src/modules/requests/`, `apps/mobile/`, `apps/web/` |
| REQ-002 | Fixed quote before confirmation | 0.1, 2.1, 2.3, 2.4 | `apps/api/src/modules/pricing/`, customer clients |
| REQ-003 | P2P tariff range | 0.1, 2.1 | pricing catalog and tariff tests |
| REQ-004 | Professional tariff range | 0.1, 2.1 | pricing catalog and tariff tests |
| REQ-005 | Broadcast to verified nearby providers | 4.2, 4.3, 4.4 | dispatch module and offer tests |
| REQ-006 | Exactly one eligible provider assignment | 4.3, 4.4 | database concurrency tests |
| REQ-007 | Authorized live tracking | 5.1, 5.2 | tracking gateway and access tests |
| REQ-008 | Reserve funds before dispatch | 3.1, 3.2, 3.3, 4.3 | payment adapter and authorization-before-broadcast tests |
| REQ-009 | Capture only after PIN completion | 5.3 | completion and capture idempotency tests |
| REQ-010 | Verify provider before paid work | 4.1, 4.2 | provider review workflow |
| REQ-011 | Ratings after completion | 6.2 | rating module and eligibility tests |
| REQ-012 | Shared API for mobile and browser | 1.1, 2.4, 4.2, 5.2, 6.1 | shared contracts and client journey tests |
| REQ-013 | Authentication and role-based access | 1.3, 1.4, 5.1, 6.1 | auth module and role/resource denial tests |
| REQ-014 | Durable records across restarts | 1.2, 2.3, 4.3, 5.3, 7.1 | PostgreSQL integration and restart tests |
| REQ-015 | Provider onboarding and review | 4.1, 4.2, 7.3 | onboarding flow and operator verification audit |
| REQ-016 | PSP auth/capture/cancel/refund without raw card storage | 0.2, 3.1, 3.2, 3.3, 5.3, 7.3 | sandbox adapter tests and provider approval |
| REQ-017 | Cancellation and release/refund policy | 0.1, 2.3, 3.2, 3.3 | cancellation rules and financial outcome tests |
| REQ-018 | Operator tools for service exceptions | 4.1, 4.4, 6.1, 6.2 | operator console and role tests |
| REQ-019 | Audit history for critical changes | 1.2, 1.4, 3.2, 4.1, 5.3, 6.1 | append-only audit records and audit tests |
| REQ-020 | Operations logs, health and actionable alerts | 1.1, 1.4, 3.2, 4.3, 4.4, 6.1, 7.2 | dashboards, alert checks and runbooks |
| REQ-021 | Tested backup and restore | 1.2, 7.1, 7.2 | recorded restore rehearsal |
| REQ-022 | Privacy notices and data lifecycle | 0.1, 1.4, 2.2, 4.1, 4.2, 7.3 | approved notice, consent and retention/deletion evidence |
| REQ-023 | Abuse prevention and authorization | 1.1, 1.3, 1.4, 3.1, 5.1, 7.2 | rate-limit, authorization and security test results |
| REQ-024 | Staging/production releases and rollback | 1.1, 7.1, 7.2, 7.3 | deployment pipeline, rollback and launch checklist |
