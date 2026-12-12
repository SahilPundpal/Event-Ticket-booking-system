# Event Ticket Booking System

This Incubyte assessment will let people browse events and book tickets. Development will follow test-driven development, SOLID principles, and clean architecture in small increments.

Only the development environment is in place. The frontend displays the project title. Express starts without any routes, so a request to `/` returns 404.

## Stack and layout

- `frontend/` uses React, TypeScript, Vite, and Tailwind CSS. Vitest runs with jsdom, React Testing Library, and jest-dom.
- `backend/` uses Node.js, Express, and TypeScript. Vitest runs in Node with Supertest available for HTTP tests.
- Neon PostgreSQL is planned. The Prisma CLI and client are installed. Database connection setup, schema design, and migrations are deferred.
- `prompts/` is reserved for original AI conversation history.

## Local setup

Use Node.js 22.18.0 and npm 10. Run commands from the repository root. Both npm workspaces share one lockfile.

```sh
npm ci
```

No environment files or database credentials are required. To change the backend port, copy `backend/.env.example` to `backend/.env` and edit `PORT`. Leave `DATABASE_URL` empty. The frontend example reserves `VITE_API_URL` for future API calls. Keep secrets out of `VITE_` variables because they are visible to the browser.

Run these commands in separate terminals.

| Command                | Default address         |
| ---------------------- | ----------------------- |
| `npm run dev:frontend` | <http://localhost:5173> |
| `npm run dev:backend`  | <http://localhost:3000> |

## Verification

- `npm run lint` runs ESLint in both workspaces.
- `npm run format:check` checks Prettier formatting. Use `npm run format` to apply it.
- `npm run typecheck` checks both TypeScript projects.
- `npm run build` writes production output to `frontend/dist/` and `backend/dist/`.
- `npm test` runs Vitest in both workspaces. No tests exist yet, so Vitest reports no test files and exits with code 1.

For watch mode, run `npm run test:watch -w frontend` or `npm run test:watch -w backend`.
