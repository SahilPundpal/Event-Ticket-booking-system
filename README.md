# Event Ticket Booking System

This Incubyte assessment will let people browse events and book tickets. Development will follow test-driven development, SOLID principles, and clean architecture in small increments.

The backend supports registration at `POST /api/auth/register` and login at `POST /api/auth/login`. The frontend displays the project title.

## Stack and layout

- `frontend/` uses React, TypeScript, Vite, and Tailwind CSS. Vitest runs with jsdom, React Testing Library, and jest-dom.
- `backend/` uses Node.js, Express, and TypeScript. Vitest runs the unit and integration suites. Supertest sends HTTP requests to the Express app.
- `backend/prisma/` contains the PostgreSQL schema and migration history for Neon. The backend uses Prisma 7 with the PostgreSQL driver adapter.
- `prompts/` is reserved for original AI conversation history.

## Local setup

Use Node.js 22.18.0 and npm 10. Run commands from the repository root. Both npm workspaces share one lockfile.

```sh
npm ci
npm run prisma:generate
```

Generate the client after a fresh install and after schema changes. The generated TypeScript in `backend/src/generated/prisma/` is ignored by Git. Client generation and schema validation work offline.

If `backend/.env` does not exist, copy `backend/.env.example` to it. Set `PORT` to change the server port. Keep credentials out of the frontend and all `VITE_` variables.

- `DATABASE_URL` supplies the pooled connection for the shared client in `backend/src/prisma.ts`.
- `DIRECT_URL` supplies the direct connection to the same database for Prisma CLI, migrations, and Studio via `backend/prisma.config.ts`.
- `TEST_DATABASE_URL` supplies the connection to a separate Neon testing branch. Use a branch that already has the application schema.
- `JWT_SECRET` signs one-hour HS256 login tokens. Generate 32 cryptographically random bytes, encode them as 64 hexadecimal characters, and store the resulting text in `backend/.env` for local development. Use a separate secret per environment. The server requires at least 32 UTF-8 bytes and has no fallback. Restart the server after changing the secret.

Run these commands in separate terminals.

| Command                | Default address         |
| ---------------------- | ----------------------- |
| `npm run dev:frontend` | <http://localhost:5173> |
| `npm run dev:backend`  | <http://localhost:3000> |

## Prisma workflow

Run `npm run prisma:validate` to check the schema. Review [the initial SQL migration](backend/prisma/migrations/20261212151335_init/migration.sql) before deployment. It assumes an empty application schema.

Foreign key constraints restrict the deletion of users and events
with existing bookings. Booking cancellation will be handled
through the service layer.

- `npm run prisma:deploy` applies pending migrations to the database selected by `DIRECT_URL`. Run it only after review.
- `npm run prisma:migrate -- --name change_name` creates and applies a migration during development. Use a disposable development database for this command.
- `npm run prisma:studio` opens the database editor.

## Backend tests

Run these commands from the repository root after generating Prisma Client.

| Command                        | What runs                                                          |
| ------------------------------ | ------------------------------------------------------------------ |
| `npm run test:unit`            | Offline unit tests with synthetic URLs and mocked database clients |
| `npm run test:integration`     | Supertest, PostgreSQL schema, registration and login checks        |
| `npm test --workspace backend` | Both backend suites                                                |

Integration tests require all three database variables in `backend/.env`. The Prisma client uses only `TEST_DATABASE_URL` in test mode. It checks both production URLs to reject matching direct or pooled hosts before creating the adapter. The schema check expects `User`, `Event`, and `Booking` in `public`. Registration and login tests create and remove synthetic users on the testing branch. Login tests generate their own temporary signing secret.

Place backend tests in `backend/tests/unit/` or `backend/tests/integration/` with a `.test.ts` suffix. For HTTP tests, import `app` from `backend/src/app.ts` and pass it to Supertest. No development server is needed. The integration setup disconnects the shared Prisma client after each test file.

## Verification

- `npm run lint` runs ESLint in both workspaces.
- `npm run format:check` checks Prettier formatting. Use `npm run format` to apply it.
- `npm run typecheck` checks both TypeScript projects.
- `npm run build` writes production output to `frontend/dist/` and `backend/dist/`.
- `npm test` runs both workspaces, including backend integration tests. The frontend currently has no test files, so its Vitest command exits with code 1.

For watch mode, run `npm run test:watch -w frontend` or `npm run test:watch -w backend`.
