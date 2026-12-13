# Juniha Care — Architecture & Integration Guide

## 1. Modular Monolith Architecture
Juniha Care runs as a TypeScript modular monolith on Node.js (`server.ts`) combining an Express REST API (`/api/v1/*`) with the React + Vite + Tailwind storefront (`src/`).

- **Domain Models (`src/types/store.ts`)**: Strict TypeScript contracts (`strict: true`) for products, shade/size variants, categories, brands, combo offers, customer accounts, orders, fulfillment timelines, and controlled theme settings.
- **Validation Layer (`src/server/validation/schemas.ts`)**: Zod schemas validate all incoming customer, order, media presign, and admin requests at the API boundary.
- **Service Layer (`src/server/services/`)**:
  - `catalogService.ts`: Storefront queries, admin product/category/brand/combo/promo CRUD, and customer lookup/registration with settings sanitization (`sanitizeSettings`).
  - `orderService.ts`: Server-authoritative combo bundle savings, promo evaluation, Bangladesh delivery charge calculation, atomic stock deduction, order tracking, automatic restocking on cancellation, and sales reporting.
  - `authService.ts`: Owner portal authentication via `ADMIN_PASSCODE` env secret or first-run `scrypt` hashed claim (`POST /api/v1/admin/bootstrap`), timing-safe verification, rate-limited login, and HMAC-SHA256 Bearer tokens.
  - `storageService.ts`: `IMediaStorageAdapter` for Cloudinary / S3-compatible presigned image uploads (images are referenced by URL rather than stored as binaries in a database).
- **Repository Layer (`src/server/repositories/storeRepository.ts`)**: `IServerStoreRepository` currently backed by `FileStoreRepository` (`.data/store.json`) and `MemoryStoreRepository` for tests—ready to swap for a managed PostgreSQL + Prisma adapter when provisioned.
- **Frontend UI & API Client (`src/services/apiClient.ts`, `src/components/ui/`)**: Typed `/api/v1/*` client, shadcn-style UI primitives (`Button`, `Card`, `Input`, `Badge`), and English (`en`) / Bangla (`bn`) localization (`src/i18n/translations.ts`).

## 2. Testing & Future Integrations
- **Unit & API Integration Tests (`tests/`)**: Run `npm test` (Vitest) to verify `OrderService` stock/pricing logic and `/api/v1/*` routes against `MemoryStoreRepository`.
- **Payment & Courier Interfaces (`src/services/integrations.ts`)**: Clean `IPaymentGatewayAdapter` (SSLCommerz, bKash Tokenized, Nagad) and `ICourierAdapter` (Steadfast, Pathao, RedX) contracts prepared for activation.
- **E2E & Database Migration Ready**: Repository interfaces and versioned `/api/v1/*` endpoints allow adopting PostgreSQL + Prisma migrations and Playwright E2E suites without rewriting UI or business services.
