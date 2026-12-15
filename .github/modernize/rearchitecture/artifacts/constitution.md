# Project Constitution

1. Preserve fixed prices and ETA transparency before customer confirmation.
2. The first eligible verified provider to accept gets the request.
3. Payments are authorized only for confirmed requests and captured only after PIN completion.
4. Customer and provider location data must be protected by server-side authorization.
5. Implement a modular monolith before considering microservices.
6. Browser and mobile clients must use the same API contracts.
7. No secret or provider credential may be committed.
8. Never expose customer, provider, payment or precise location data outside an authorized purpose.
9. Financial state transitions must be idempotent, auditable and reconciled with the payment provider.
10. A component is not production-ready until its tests, monitoring, failure behavior and operational owner are documented.
11. Business, legal and payment-provider decisions must be explicit launch gates; implementation must not silently invent them.
