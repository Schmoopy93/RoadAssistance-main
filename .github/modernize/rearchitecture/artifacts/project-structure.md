# Project Structure

## Project Type

Full-stack monorepo with mobile, web, admin and API runtimes.

## Repository Layout

- `apps/mobile/` - React Native with Expo for iOS and Android
- `apps/web/` - React/Vite responsive browser app
- `apps/admin/` - planned operator console
- `apps/api/` - Express/TypeScript modular monolith
- `packages/shared/` - TypeScript contracts, validation, and domain types
- `prisma/` - PostgreSQL schema and versioned migrations
- `infrastructure/` - Docker Compose and deployment configuration

## Functional Domains

- Request intake and quote calculation
- Provider discovery and broadcast
- Assignment and dispatch
- Live location tracking
- Identity, verification and ratings
- Payment reservation and capture
- Admin operations and provider onboarding

## API Module Structure

- `auth/`
- `users/`
- `providers/`
- `requests/`
- `pricing/`
- `matching/`
- `tracking/`
- `payments/`
- `ratings/`
- `admin/`

Each API module owns its routes and use cases; infrastructure adapters own persistence and external integrations. Modules communicate through explicit application services or in-process events, not direct database access across module boundaries. The Prisma schema and initial PostgreSQL migration define the durable data model; API repositories are still in-memory until T006 and are not production-ready.
