# Proposed MVP Tech Stack

## Current Prototype

- React Native 0.81 with Expo SDK 54 for mobile
- React 19 with Vite 7 and TypeScript for web
- Express 5 API with Socket.IO and Zod
- In-memory Maps for requests, providers, ratings and payment reservations

The current API has no durable persistence or authentication. Its fixed PIN, demo providers and open administrative/tracking operations are demonstration-only and must not be exposed publicly.

## Commercial Target

## Clients

- React Native 0.81+ with Expo SDK 54+
- React with Vite for browser and admin web surfaces, sharing contracts with mobile
- TypeScript
- React Query for server state
- Zustand for small local UI state
- Expo Location for mobile GPS
- Mapbox or MapLibre for live maps

## API

- Node.js 24 LTS
- TypeScript
- Express (retain the existing API framework unless a measured need justifies migration)
- Zod for request validation
- Prisma ORM and PostgreSQL
- PostGIS for location-based provider search
- PostgreSQL
- Redis for presence, short-lived state and distributed locks
- Socket.IO or a managed WebSocket gateway for live tracking

## External Services

- Payment-provider adapter selected after validating merchant eligibility and authorization/capture/refund support in Serbia; do not assume Stripe availability or capability for the chosen business model
- Firebase Cloud Messaging or Expo Push for notifications
- Mapbox/Google Maps geocoding and routing
- Object storage for provider documents and photos

## Architecture Rule

Use a modular monolith for the MVP. Split modules only when independent deployment or scaling is demonstrably required.

Database migrations are managed from the repository root with `npm run db:migrate:dev` for development and `npm run db:migrate:deploy` for deployment. Supply `DATABASE_URL` through the local environment or secret manager; do not commit credentials. The initial schema defines durable entities, but API repositories remain in-memory until T006.

Production prerequisites include real authentication and role checks, secrets management, database migrations, durable job/event handling, payment-provider reconciliation, backups, observability and operational runbooks.
