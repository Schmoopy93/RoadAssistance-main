# Feature Specification: PomoćNaPutu MVP

**Created**: 2026-12-14
**Status**: Draft
**Input**: PPTX presentation for an on-demand roadside assistance platform

## Scope Baseline

- **Discovery method**: Extracted presentation slides and architecture requirements
- **Total items discovered**: 8 product-flow units plus 16 commercial operations requirements
- **Items in scope**: 24 requirements for the Serbia-first commercial release

## User Scenarios & Testing

### US1 - Customer requests roadside assistance (Priority P1)

The customer selects the problem category and GPS location, sees a fixed price and ETA, then submits a request.

**Independent Test**: A customer can create a request and receive a broadcasted request status.

**Acceptance Scenarios**:
1. Given a supported problem category and valid location, When the customer confirms, Then the request is created with a fixed RSD quote.
2. Given an unavailable GPS location, When the customer enters a manual location, Then the request can continue.

### US2 - Nearby provider accepts request (Priority P1)

Nearby verified providers receive a broadcast and the first eligible provider wins.

**Acceptance Scenarios**:
1. Given two eligible providers, When only one accepts, Then that provider is assigned atomically.
2. Given an unverified provider, When it accepts, Then the system rejects it.

### US3 - Customer tracks provider arrival (Priority P1)

The customer and assigned provider receive live location and ETA updates.

**Acceptance Scenarios**:
1. Given an accepted request, When the provider sends a location update, Then the customer sees the latest location.
2. Given an unauthorized subscriber, When it subscribes to tracking, Then access is denied.

### US4 - Payment reservation and completion (Priority P1)

The customer card is authorized before dispatch and captured after a PIN confirms completion.

**Acceptance Scenarios**:
1. Given a valid payment method, When the request is accepted, Then funds are reserved.
2. Given an invalid completion PIN, When completion is attempted, Then payment remains reserved.

### US5 - Provider verification and ratings (Priority P2)

Administrators verify providers and customers/providers can leave ratings.

**Acceptance Scenarios**:
1. Given a pending provider, When an administrator verifies it, Then it becomes eligible for broadcasts.
2. Given a completed request, When the customer submits a rating, Then the provider rating is updated.

### Edge Cases

- No provider accepts within the broadcast window
- Payment authorization fails
- Provider disconnects during live tracking
- Stale GPS updates
- Duplicate acceptance requests

## Requirements

### Functional Requirements

- **REQ-001**: The system MUST allow guest or registered customers to submit a roadside request with category and GPS location.
- **REQ-002**: The system MUST return a fixed RSD quote before the customer confirms.
- **REQ-003**: P2P categories MUST be quoted from 1,500 to 2,500 RSD.
- **REQ-004**: Professional categories MUST be quoted from 3,500 to 9,000+ RSD.
- **REQ-005**: The system MUST broadcast requests to verified providers in the nearby radius.
- **REQ-006**: The system MUST atomically assign the first eligible provider that accepts.
- **REQ-007**: The system MUST expose live provider-location tracking to authorized parties.
- **REQ-008**: The system MUST reserve funds before provider dispatch.
- **REQ-009**: The system MUST capture payment only after PIN-confirmed completion.
- **REQ-010**: The system MUST verify provider profiles before broadcast eligibility.
- **REQ-011**: The system MUST allow customer and provider ratings after completion.
- **REQ-012**: The system MUST support browser and mobile clients through the same API.
- **REQ-013**: The system MUST authenticate customers, providers and operators and enforce role-based access on every protected operation.
- **REQ-014**: The system MUST persist business records durably and preserve request, assignment and payment state across restarts.
- **REQ-015**: The system MUST support provider onboarding and require an operator's verification decision before a provider can accept paid work.
- **REQ-016**: The system MUST use a payment service provider for authorization, capture, cancellation and refunds without storing raw card data.
- **REQ-017**: The system MUST allow customers to cancel eligible requests and must release or refund any related authorization according to the agreed cancellation policy.
- **REQ-018**: The system MUST provide authorized operators with tools to review providers, requests, cancellations and payment exceptions.
- **REQ-019**: The system MUST record an auditable history for administrative, provider-verification and payment state changes.
- **REQ-020**: The system MUST provide operational logs, health checks and actionable alerts for failed request, notification and payment workflows.
- **REQ-021**: The system MUST support tested database backup and restore procedures before production launch.
- **REQ-022**: The system MUST provide clear privacy notices and enforce approved retention, access and deletion rules for personal and location data.
- **REQ-023**: The system MUST protect public and authenticated operations from abuse through validation, rate limits and authorization checks.
- **REQ-024**: The system MUST support separate staging and production configurations, controlled releases and rollback.

## Key Entities

- **User**: customer, provider or administrator identity
- **ProviderProfile**: provider type, skills, radius and verification status
- **RoadsideRequest**: category, location, status, quote and assigned provider
- **ProviderOffer**: provider-specific broadcast response
- **Assignment**: accepted provider and timestamps
- **LocationUpdate**: provider position and ETA
- **PaymentReservation**: authorization and capture state
- **Rating**: mutual feedback for completed service

## Success Criteria

- A customer can create a request in under 30 seconds
- The fixed quote is visible before confirmation
- The first eligible provider acceptance wins
- Live location updates are visible to authorized participants
- Completion rejects invalid PINs and prevents duplicate capture
- Provider verification blocks unverified providers
- No protected operation succeeds without the correct authenticated role
- Business records survive API restarts and a tested restore recovers a known backup
- Payment state is reconciled from provider-confirmed events without storing card numbers
- Operators can trace a request from creation through completion or cancellation

## Assumptions

- Initial launch covers one pilot city and E-75
- The initial launch is Serbia-first; final pilot city and service area require a business decision.
- Guest request creation may be retained, but a verified contact channel is required before paid dispatch.
- The payment provider and settlement model are not selected. A provider must be confirmed as supporting the intended Serbian merchant, currency, authorization/capture, refunds and digital wallets before payment implementation.
- Privacy, retention, consumer terms, tax/invoicing, provider agreements and insurance rules require review by qualified business and legal owners before launch.
- Prototype-only in-memory records, fixed PINs, demo provider profiles and unauthenticated administrative actions are not acceptable in any commercial environment.
