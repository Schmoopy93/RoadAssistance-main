# Data Model

## Proposed MVP Entities

### User

- `id`, `phone`, `email`, `role`, `status`, `createdAt`
- Roles: customer, provider, admin

### ProviderProfile

- `id`, `userId`, `type`, `skills`, `serviceRadiusKm`, `verificationStatus`, `ratingAverage`
- Provider types: roadside-helper or professional-master

### RoadsideRequest

- `id`, `customerId`, `category`, `description`, `location`, `status`, `quoteAmount`, `currency`, `etaMinutes`, `providerId`
- Status: draft, broadcast, matched, accepted, in_progress, completed, cancelled

### Quote

- `id`, `requestId`, `amount`, `currency`, `etaMinutes`, `expiresAt`

### ProviderOffer

- `id`, `requestId`, `providerId`, `status`, `expiresAt`
- Status: sent, accepted, declined, expired

### Assignment

- `id`, `requestId`, `providerId`, `acceptedAt`, `completedAt`

### LocationUpdate

- `id`, `requestId`, `providerId`, `coordinates`, `heading`, `speed`, `recordedAt`

### PaymentReservation

- `id`, `requestId`, `providerId`, `amount`, `currency`, `providerReference`, `status`
- Status: authorized, captured, cancelled, refunded

### Rating

- `id`, `requestId`, `fromUserId`, `toUserId`, `score`, `comment`

### AuthIdentity

- `id`, `userId`, `phone`, `email`, `status`, `verifiedAt`
- Authentication secrets and OTPs must be stored/handled by an approved identity provider or securely hashed and short-lived.

### AuditEvent

- `id`, `actorId`, `action`, `subjectType`, `subjectId`, `metadata`, `createdAt`
- Append-only record for operator decisions and financial state changes.

### PaymentEvent

- `id`, `reservationId`, `providerEventId`, `eventType`, `idempotencyKey`, `processedAt`
- Used to deduplicate provider callbacks and reconcile authorization/capture/refund.

### ProviderDocument

- `id`, `providerId`, `documentType`, `storageKey`, `reviewStatus`, `expiresAt`
- Store files in private object storage; persist references and review metadata only.

## Relationships

- User 1:1 ProviderProfile for provider users
- RoadsideRequest 1:N ProviderOffer
- RoadsideRequest 1:1 Assignment after acceptance
- RoadsideRequest 1:N LocationUpdate
- RoadsideRequest 1:1 PaymentReservation
- RoadsideRequest 1:N Rating
- User 1:N AuditEvent as actor
- PaymentReservation 1:N PaymentEvent
- ProviderProfile 1:N ProviderDocument

## Persistence Constraints

- IDs use UUIDs; monetary values use fixed-precision decimals, and coordinates use bounded decimal latitude/longitude columns.
- A request can have at most one quote, assignment and payment reservation. A provider can receive only one offer per request.
- Payment events have unique provider event IDs and idempotency keys; ratings are unique per request and author.
- Authentication identities contain issuer/subject references and verification state only; OTP secrets and raw card data are not stored.
- Audit events are append-only at the database layer. Provider-document files remain in private object storage; the database stores references and review metadata only.
- Location retention, deletion and access policies remain launch requirements and must be implemented before production use.
