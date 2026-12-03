# Hotel Rate Comparator using Temporal Workflows

Full-stack hotel search and rate comparison application built with **Node.js**, **TypeScript**, **Temporal SDK**, **Express**, and **React (Vite + TypeScript)**.

## Architecture

- **`backend/`**:
  - **Temporal Workflow (`src/temporal/workflows.ts`)**: Calls Supplier A and Supplier B in parallel, enforces a 5-second per-supplier timeout (cancelling slow activities cleanly via `CancellationScope`), retries transient failures up to 3 attempts, selects the cheapest rate (with deterministic tie-breaking favoring Supplier A), handles empty responses (`"No hotels found"`), throws on total supplier failure, and supports graceful mid-way user cancellation.
  - **Temporal Activities (`src/temporal/activities.ts`)**: Queries `/supplierA/hotels` and `/supplierB/hotels` with periodic heartbeats and `AbortController` / `Context.current().cancellationSignal` wiring so cancelled or timed-out HTTP requests abort immediately.
  - **Mock Supplier APIs & Node.js Dummy Data (`src/suppliers/mockSuppliers.ts`, `src/data/dummyHotels.ts`)**: Exposes `/supplierA/hotels` and `/supplierB/hotels` returning `{ hotelId, name, price }` lists across multiple dummy cities (`New York`, `London`, `Paris`, `Tokyo`, `Mumbai`, `San Francisco`) and supports simulating delays, >5s timeouts, empty responses, server errors, and transient fail-N-times behaviors.
  - **Express API (`src/server.ts`)**: Exposes `/api/search-hotels`, `/api/cities`, `/api/health`, and `/api/search-hotels/:workflowId/cancel`, automatically launching an embedded local Temporal Server if no external Temporal Server is running at `localhost:7233`.
- **`frontend/`**:
  - React + TypeScript UI with City, Check-in Date, Check-out Date, dummy-data Scenario selector, loading state with mid-way **Cancel Search** button, success display (hotel name, price, supplier, supplier breakdown), and clear error handling.

## Quick Start

### 1. Backend
```bash
cd backend
npm install
npm run dev
```
The backend listens on `http://localhost:4000`.

### 2. Frontend (React)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### 3. Run Automated Tests & Node.js Dummy Data Script
```bash
cd backend
npm test          # Unit tests + Temporal workflow scenario tests (Basic + Advanced)
npm run test:dummy # End-to-end Node.js dummy data test script
```
