# Event Ticket Booking System

This Incubyte assessment will let people browse events and book tickets. Development will follow test-driven development, SOLID principles, and clean architecture in small increments.

The development environment, Prisma schema, and initial SQL migration are ready for review. The frontend displays the project title. Express starts without any routes, so a request to `/` returns 404.

## Stack and layout

- `frontend/` uses React, TypeScript, Vite, and Tailwind CSS. Vitest runs with jsdom, React Testing Library, and jest-dom.
- `backend/` uses Node.js, Express, and TypeScript. Vitest runs in Node with Supertest available for HTTP tests.
- `backend/prisma/` contains the PostgreSQL schema and migration history for Neon. The backend uses Prisma 7 with the PostgreSQL driver adapter.
- `prompts/` is reserved for original AI conversation history.

## Local setup

Use Node.js 22.18.0 and npm 10. Run commands from the repository root. Both npm workspaces share one lockfile.

```sh
npm ci
npm run prisma:generate
```

Generate the client after a fresh install and after schema changes. The generated TypeScript in `backend/src/generated/prisma/` is ignored by Git. Client generation and schema validation work offline.

If `backend/.env` does not exist, copy `backend/.env.example` to it. Set `PORT` to change the server port. For database access, use two Neon URLs for the same branch and database. Keep credentials out of the frontend and all `VITE_` variables.

- `DATABASE_URL` supplies the pooled connection for the shared client in `backend/src/prisma.ts`.
- `DIRECT_URL` supplies the direct connection for Prisma CLI, migrations, and Studio via `backend/prisma.config.ts`.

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

## Verification

- `npm run lint` runs ESLint in both workspaces.
- `npm run format:check` checks Prettier formatting. Use `npm run format` to apply it.
- `npm run typecheck` checks both TypeScript projects.
- `npm run build` writes production output to `frontend/dist/` and `backend/dist/`.
- `npm test` runs Vitest in both workspaces. No tests exist yet, so Vitest reports no test files and exits with code 1.

For watch mode, run `npm run test:watch -w frontend` or `npm run test:watch -w backend`.
