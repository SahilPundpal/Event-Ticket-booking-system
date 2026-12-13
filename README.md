# Eventora

Eventora is a full-stack event discovery and ticket booking application for the Incubyte software engineering assessment. A single PostgreSQL transaction reserves seats and records the price paid. Customers can review their own history and cancel future bookings. Administrators manage events and add inventory through the same application.

![Eventora discovery page](docs/screenshots/dashboard.png)

[Verification results](TEST_REPORT.md) · [Local demo](#local-admin-demo) · [HTTP API](#http-api) · [Screenshots](#screenshots) · [My AI Usage](#my-ai-usage)

## Features

- Register, sign in, show or hide a password, and sign out. A one-hour session controls navigation. The API enforces identity and roles independently.
- Browse upcoming events, including free and sold-out listings. Combine name, venue, category, UTC date and price filters. Reset the search or retry failed reads.
- Choose a quantity, preview the INR total, book and see the confirmed price. A conflict refreshes availability. Repeated intentional purchases create independent bookings.
- Review confirmed and cancelled tickets, including the original total, booking time and current event details. Confirm cancellation before an event starts.
- As an administrator, create and edit events, add seats and delete events without booking history. Administrators can also buy and cancel their own tickets.

## Stack and structure

The npm workspaces share a lockfile. The frontend uses React 19, TypeScript, Vite, Tailwind CSS, HTML and CSS, locally bundled DM Sans, Lucide icons and original SVG artwork. The API uses Node.js, Express 5, TypeScript, Zod, Argon2id, jose, Prisma 7, the PostgreSQL driver adapter and PostgreSQL on Neon or locally.

```text
backend/
  prisma/                 PostgreSQL schema and reviewed migration
  src/
    app.ts, server.ts     Express routes and separate HTTP listener
    auth/                 Credentials, JWT and access checks
    events/               Event validation, controllers and database queries
    bookings/             Receipts, inventory transactions and history
    demo*.ts              Explicit local-only demo
  tests/                  Vitest unit and Supertest integration suites
frontend/
  src/
    App.tsx, Auth.tsx      Hash routes and sessions
    Discover.tsx          Search, results and ticket purchase
    Bookings.tsx          History and cancellation
    Admin.tsx             Event management
    api.ts, ui.tsx        HTTP, formatting, loading and dialogs
    test/                 Vitest and React Testing Library
docs/screenshots/         Rendered Chrome captures
prompts/                  Reserved for authentic assessment conversations
TEST_REPORT.md            Executed checks and reproduction instructions
```

The SPA sends same-origin requests to `/api`. Express authenticates protected requests before passing them to controllers. Controllers handle HTTP input and response shapes. Services own Prisma operations and domain outcomes. Supertest imports the Express app directly. Tests do not start the development listener.

## Install

Use Node.js **22.18.0**, npm 10 and a PostgreSQL database. Run commands from the repository root. The optional local admin demo uses PostgreSQL client tools and PowerShell 7.

```sh
npm ci
npm run prisma:validate
npm run prisma:generate
```

Generate Prisma Client after installation and after changing the schema. It lives under the ignored `backend/src/generated/prisma/` directory. Schema validation and client generation work offline.

Choose **one** backend mode. The local demo is the quickest way to review both roles. Normal development uses your own configured database.

## Local admin demo

Use a private local PostgreSQL instance. Reserve a new database named `eventora_demo` for this purpose only. The example assumes a local PostgreSQL role named `postgres` with permission to create databases, listening on port 5432. Use a dedicated shell. The password prompts keep secrets out of shell history.

**First use only** — create the empty database and apply the existing migration. If the dedicated database already exists and is migrated, skip creation and deployment. The URL builder below fixes the destination to the loopback interface.

```powershell
createdb -h 127.0.0.1 -p 5432 -U postgres eventora_demo
if ($LASTEXITCODE -ne 0) { throw 'Database creation failed. Check the local database before continuing.' }
```

**Each session** — configure the demo in the same shell. Supply the local PostgreSQL password and choose a temporary administrator password of at least 12 characters. Keep the same administrator credentials for reruns.

```powershell
$local = [UriBuilder]::new('postgresql', '127.0.0.1', 5432, 'eventora_demo')
$local.UserName = 'postgres'
$local.Password = [Uri]::EscapeDataString((Read-Host 'Local PostgreSQL password' -MaskInput))
$env:DEMO_DATABASE_URL = $local.Uri.AbsoluteUri
$env:NODE_ENV = 'development'
$env:DEMO_ADMIN_EMAIL = Read-Host 'Demo admin email'
$env:DEMO_ADMIN_PASSWORD = Read-Host 'Demo admin password' -MaskInput
```

Apply the migration once in this shell before starting the demo. The temporary override only directs the Prisma CLI at the newly created local database.

```powershell
$previous = $env:DIRECT_URL
try {
  $env:DIRECT_URL = $env:DEMO_DATABASE_URL
  npm run prisma:deploy
  if ($LASTEXITCODE -ne 0) { throw 'Migration failed.' }
} finally {
  $env:DIRECT_URL = $previous
}
```

Start the API in that shell. Run the second command in another terminal.

```sh
npm run demo --workspace backend
```

```sh
npm run dev:frontend
```

Open <http://localhost:5173>. Sign in with the supplied admin email and password. Use **Manage events** to review administrative actions. Log out and choose **Create account** to exercise a regular user journey. Stop the servers with Ctrl+C and close the demo shell to clear temporary settings.

The demo command requires explicit development mode, `127.0.0.1`, an explicit port and the dedicated database name. It rejects URL query overrides, test mode, and collisions with configured application or test database names. It binds the API to loopback on port 3000 with a new random signing key per run. It hashes the supplied password with Argon2id and refuses existing non-admin accounts or mismatched passwords. Reruns skip existing event codes and preserve edited records and booking history. Nine demo events span six categories with dates relative to initial insertion. Existing dates do not roll forward. Create new events from the admin view as needed.

## Normal development

### Backend environment

Copy `backend/.env.example` to `backend/.env` only if the file does not exist. The backend resolves it relative to the backend workspace. Existing process variables take precedence. Keep secrets out of version control.

| Variable            | Value                                                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`              | `3000` by default. Keep the Vite proxy target in sync if changed.                                                                                           |
| `DATABASE_URL`      | Pooled PostgreSQL connection for the intended development database                                                                                          |
| `DIRECT_URL`        | Direct connection to that same database for Prisma CLI commands                                                                                             |
| `TEST_DATABASE_URL` | A separate, schema-ready testing endpoint                                                                                                                   |
| `JWT_SECRET`        | An independent random secret per environment. Use at least 32 random bytes encoded as hex. The server enforces at least 32 UTF-8 bytes and has no fallback. |

On Neon, use the pooled and direct endpoints from the same development branch. Use a separate branch with its own endpoint for tests. Keep TLS certificate verification enabled. No real credentials are needed in frontend variables.

Review the [initial migration](backend/prisma/migrations/20261212151335_init/migration.sql) and confirm the target of `DIRECT_URL` before applying pending migrations. Skip deployment on already migrated databases with no pending changes.

```sh
npm run prisma:deploy
npm run dev:backend
```

For future schema development, `npm run prisma:migrate -- --name change_name` creates and applies a migration on a disposable development database. Review generated SQL, including the custom checks. `npm run prisma:studio` opens Prisma Studio against the direct endpoint.

### Frontend

In a second terminal, run `npm run dev:frontend` and open <http://localhost:5173>. The Vite dev proxy sends `/api` to `127.0.0.1:3000`. The SPA needs no frontend environment file. The original `VITE_API_URL` example is unused. For a built site, serve `frontend/dist` with a same-origin reverse proxy for `/api`. The compiled API runs with `npm start --workspace backend` after the build.

## Testing and verification

Use an isolated testing database containing the schema and no sensitive data. Create a separate Neon testing branch from a schema-only development branch, or apply the migration to a fresh test database in a separate shell using its own direct connection. Restore the normal development endpoints before running tests. Do not point the normal CLI at production to prepare tests.

Vitest sets test mode. The shared Prisma client requires all three database settings and selects only `TEST_DATABASE_URL`. It rejects missing or invalid URLs and matches direct and pooled hostnames after normalization. Different credentials do not make a shared endpoint safe. Verify the branch independently, since hostname comparison cannot prove that two arbitrary aliases lead to different databases. Integration tests create synthetic fixtures and clean up scoped records. Demo rows live in a separate database.

```sh
npm run test:unit
npm run test:integration
npm test --workspace backend
npm test --workspace frontend
npm run typecheck
npm run lint
npm run format:check
npm run build
```

`npm test` runs both workspaces. Use `npm test --workspace backend -- booking.test.ts` to focus on booking. For a network-constrained test branch, `npm test --workspace backend -- --no-file-parallelism` preserves simultaneous requests within a test. See [TEST_REPORT.md](TEST_REPORT.md) for observed results and limitations.

## HTTP API

Send JSON bodies with `Content-Type: application/json`. Use `Authorization: Bearer <access-token>` on protected routes. Both roles can use the signed-in endpoints. Public registration always creates a `USER`. Login returns a token only. The server verifies HS256, `sub`, `role`, `iat` and `exp`. Ownership comes from the verified subject.

| Method and path                  | Access    | Success                                          |
| -------------------------------- | --------- | ------------------------------------------------ |
| `POST /api/auth/register`        | Public    | 201, public `user` with ID, name, email and role |
| `POST /api/auth/login`           | Public    | 200, `token`                                     |
| `POST /api/events`               | ADMIN     | 201, created `event`                             |
| `GET /api/events`                | Signed in | 200, upcoming `events`                           |
| `GET /api/events/search`         | Signed in | 200, filtered `events`                           |
| `PUT /api/events/:id`            | ADMIN     | 200, updated `event`                             |
| `DELETE /api/events/:id`         | ADMIN     | 204, empty body                                  |
| `POST /api/events/:id/book`      | Signed in | 201, confirmed `booking`                         |
| `POST /api/events/:id/add-seats` | ADMIN     | 200, updated `event`                             |
| `GET /api/bookings/me`           | Signed in | 200, personal `bookings` with nested `event`     |
| `POST /api/bookings/:id/cancel`  | Owner     | 200, cancelled `booking` with `cancelledAt`      |

### Request and response examples

Registration takes `{"name":"Anu","email":"anu@example.com","password":"<private-password>"}`. Omit `name` for login. Passwords require eight characters at registration. Email is trimmed and lowercased. Password whitespace is preserved.

Create an event with seven fields. Use a future timestamp with an explicit offset. For updates, send the same six descriptive and price fields and **omit** `availableSeats`. The dedicated add-seats action takes `{"seats":50}`.

```json
{
  "eventCode": "PUNE-JAZZ",
  "name": "Rooftop Jazz",
  "venue": "Pune",
  "category": "Music",
  "dateTime": "2030-03-20T13:30:00.000Z",
  "ticketPrice": 1499.95,
  "availableSeats": 100
}
```

Public event objects include those fields and `id`. Prices in responses are decimal strings. The following search combines all seven optional parameters.

```http
GET /api/events/search?name=Jazz&venue=Pune&category=Music&startDate=2030-03-01&endDate=2030-03-31&minPrice=0&maxPrice=1500
```

Name and venue are case-insensitive literal substrings. Category is a case-insensitive exact match. Dates are inclusive UTC calendar days and prices are inclusive. Events must start strictly in the future. Results sort by time and event code ascending. Empty lists return 200 with an empty array.

A booking request accepts only `{"tickets":2}`. An illustrative 201 response follows.

```json
{
  "booking": {
    "id": "e5f62750-7ee4-4e48-88fb-74f7a104b804",
    "userId": "309ebdb0-d076-4789-bb90-dc13359dc843",
    "eventId": "50391075-8840-4c63-b77a-f24663d3f710",
    "tickets": 2,
    "totalPrice": "2999.90",
    "status": "CONFIRMED",
    "bookedAt": "2030-03-02T12:00:00.000Z"
  }
}
```

History is newest first, with ascending booking UUID as the tiebreaker. Each entry adds the current public event and a nullable `cancelledAt`. Cancel with the booking UUID and no body. Even administrators can cancel only their own bookings.

Errors use a JSON `error` string such as `{"error":"Unauthorized"}`. Expect 400 for invalid fields, 401 for missing or invalid authentication, 403 for insufficient permissions, 404 for missing resources and 409 for conflicts such as insufficient seats, duplicate codes, started events or protected deletion. Unexpected server failures return a generic 500.

## Data and concurrency

- `User` has a UUID, unique email, Argon2id hash and role. `Event` has a UUID, unique event code, timestamp, `Decimal(12,2)` ticket price and integer inventory. Both have creation and update timestamps.
- Each `Booking` belongs to one user and one event. Both foreign keys use `ON DELETE RESTRICT`. PostgreSQL checks nonnegative prices, totals and inventory, and positive ticket quantities. Indexes support upcoming events, user history and event booking lookups.
- Booking locks the event row and conditionally decrements inventory only if the database clock is before the start and enough seats remain. PostgreSQL computes the total from that row using exact numeric arithmetic. Inserting the booking shares the transaction. A failed insert rolls the decrement back. Confirmed totals remain unchanged when event prices change.
- Adding seats uses an atomic increment bounded by the PostgreSQL integer limit. Cancellation conditionally changes an owned confirmed booking to cancelled. Only the successful transition restores tickets. A started event or overflow aborts the transaction, including the status and timestamp change. The transaction helper retries Prisma `P2034` conflicts at most twice.
- All displayed prices use INR. The UI multiplies integer paise using `BigInt` for the estimate. The server determines the final price and serializes `Decimal(22,2)` booking totals to two decimal places. Timestamps are stored with time zones and displayed in the browser's local time.

## Screenshots

The images show the live local demo using the real API and PostgreSQL. The discovery page appears above.

| Sign in                                | Search                                          | Booking                                         |
| -------------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| ![Sign in](docs/screenshots/login.png) | ![Filtered search](docs/screenshots/search.png) | ![Booking dialog](docs/screenshots/booking.png) |

| My bookings                                      | Admin dashboard                                        |
| ------------------------------------------------ | ------------------------------------------------------ |
| ![My bookings](docs/screenshots/my-bookings.png) | ![Manage events](docs/screenshots/admin-dashboard.png) |

<img src="docs/screenshots/mobile.png" alt="Event discovery on a 390 px mobile viewport" width="320">

## Limitations

- The app records bookings and releases tickets. It has no payment processor, refund workflow, seat map or email delivery.
- The UI stores the access token in per-tab session storage. Logout removes it locally. There is no refresh or server-side revocation mechanism. Protect the origin from script injection and use HTTPS outside local development.
- Lists are unpaginated. Availability can change between discovery and confirmation. The API arbitrates concurrent writes. Separate successful booking requests are independent purchases.
- The management list uses the upcoming events API. Past events remain accessible through booking history. The local demo is for development only.

## My AI Usage

ChatGPT assisted with requirement analysis, planning, test-case design, architecture discussion and review. OpenAI Codex assisted with writing tests and implementation, debugging, running checks and documenting results.

The workflow used failing HTTP or UI assertions to establish behaviour before implementation. For example, booking began with 53 failing tests. Later tests exercised concurrent additions, duplicate cancellation and rollback. Shared receipt formatting was refactored after the behaviour passed. Review included reading the existing tests and schema, checking actual failures, rerunning focused and complete suites, and exercising the real application in Chrome.

AI assistance helped enumerate race conditions and repeat the verification steps. Generated work still needed validation. A focused admin test exposed an ambiguous field label, and a separate regression test found that a stale account could receive an inventory error. Both were corrected and checked. The frontend test doubles also made a real browser walkthrough important for verifying integration.

The [prompts directory](prompts/) is reserved for original assessment conversations. The assessment requires authentic exports or share links. These must be supplied separately if absent.
