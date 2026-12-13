# Eventora test report

**Verified on 13 December 2026** on Windows with Node.js 22.18.0, npm 10.9.3, Prisma 7.10.1 and Vitest 5.1.2. These counts come from executed tests. Browser checks are reported separately.

## Automated results

| Suite               |  Files |  Passed | Failed | Skipped |
| ------------------- | -----: | ------: | -----: | ------: |
| Backend unit        |      3 |      41 |      0 |       0 |
| Backend integration |     13 |     318 |      0 |       0 |
| **Backend total**   | **16** | **359** |  **0** |   **0** |
| Frontend            |      3 |      14 |      0 |       0 |
| **Overall**         | **19** | **373** |  **0** |   **0** |

The last backend run took 76.57 seconds. The frontend run took 27.74 seconds. Times depend on the machine, database and network. No code coverage percentage was measured.

### Feature breakdown

Each row lists passing cases. The final suites contained no failures or skips.

| Suite       | Test file         | Passed | Behaviour checked                                                                                                              |
| ----------- | ----------------- | -----: | ------------------------------------------------------------------------------------------------------------------------------ |
| Unit        | databaseIsolation |      8 | Missing and invalid URLs, production endpoint variants, independent test endpoint                                              |
| Unit        | auth.middleware   |     20 | Malformed, expired and incorrectly signed JWTs, claims, roles and protected handlers                                           |
| Unit        | demoConfig        |     13 | Explicit development mode, loopback targeting, database collisions, URL overrides and credential validation                    |
| Integration | infrastructure    |      2 | Express app and PostgreSQL connectivity and schema                                                                             |
| Integration | registration      |     13 | Required fields, password hashing, default role, normalization and duplicates                                                  |
| Integration | login             |     13 | Authentication failures, whitespace, signed token identity, expiration and secret hygiene                                      |
| Integration | eventCreation     |     37 | Admin access, required input, uniqueness, precision and persistence                                                            |
| Integration | eventListing      |     15 | Authenticated access, upcoming events, tie order and public fields                                                             |
| Integration | eventSearch       |     74 | Combined text, category, date and price filters, validation and ordering                                                       |
| Integration | eventUpdate       |     59 | Admin edits, validation, uniqueness, inventory and historical booking protection                                               |
| Integration | eventDeletion     |     17 | Role checks, missing resources and booking history                                                                             |
| Integration | booking           |     53 | Ownership, quantities, exact money, rollback and simultaneous reservations                                                     |
| Integration | bookingIdentity   |      1 | Missing user with a signed token for sold-out and nonexistent events                                                           |
| Integration | addSeats          |     18 | Role restrictions, validation, inventory limits and races                                                                      |
| Integration | bookingHistory    |      5 | Owner isolation, both roles, empty history, cancellation, exact totals and timestamp ties                                      |
| Integration | cancellation      |     11 | Ownership, event start, restoration, rollback and duplicate cancellation                                                       |
| Frontend    | auth              |      5 | Protected routes, expiration, password handling, registration, logout and admin navigation                                     |
| Frontend    | journeys          |      6 | Authenticated discovery, search/reset, sold-out state, quantity, conflict refresh, history, cancellation and rejected sessions |
| Frontend    | admin             |      3 | Creation controls, six-field edits, dedicated seat increments and deletion conflicts                                           |

## Strategy and isolation

Vitest runs synthetic unit checks and Supertest HTTP integration tests against the Express application. The integration suite used the isolated Neon PostgreSQL testing branch through `TEST_DATABASE_URL`. Its endpoint was checked against both configured application endpoints before the run. The production connection settings were used only for isolation comparison. The application schema and migration history remained unchanged.

The new integration fixtures generate unique users and event codes, obtain real access tokens through login and scope cleanup to test-owned IDs. Simultaneous requests settle before cleanup. The frontend uses React Testing Library, user-event and jsdom with controlled fetch responses. Real Chrome checks cover the HTTP and database boundary.

### Development checkpoints

- The existing 53 booking cases passed unchanged on implementation. The first full backend checkpoint passed 311 tests including the previous 258.
- Before implementation, add-seats, history and cancellation produced 18, 5 and 11 failing tests respectively against missing routes. All three focused suites passed after their implementations. The shared receipt refactor passed all 345 backend tests at that point.
- The initial disabled demo configuration rejected the valid development case. After implementation all 13 configuration tests passed.
- The frontend access, journey and management groups first failed on 5, 6 and 3 missing behaviours respectively. A management test then caught a duplicate accessible label. Giving the search control its own name resolved it.
- The stale-account regression reproduced 409 and 404 responses when no reservation was possible. After the fix both requests returned 401. The final full run included this regression.

## Inventory and transaction evidence

| Scenario                                                    | Observed outcome                                                                  |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Two buyers request the final seat                           | One 201, one 409, no seats left                                                   |
| Two groups request three of five seats each                 | One booking, two seats left                                                       |
| Ten requests compete for five seats                         | Five confirmations, five conflicts, zero left                                     |
| Five groups request two tickets each from ten seats         | All five confirmed, zero left                                                     |
| Separate events booked concurrently                         | Each event retained its own correct inventory and receipts                        |
| Concurrent seat additions of 1, 4 and 8 to three seats      | All succeeded, 16 seats left                                                      |
| Booking two while adding five to three seats                | Both succeeded, six seats left and one booking                                    |
| Two increments compete at 2,147,483,646 seats               | One 200 and one 409, inventory reached the integer limit                          |
| Deleted account attempts an available booking               | 401, no receipt, inventory and event timestamps unchanged after the insert failed |
| Five simultaneous cancellations of one three-ticket booking | One 200 and four 409 responses, inventory rose from five to eight                 |
| Restoration would overflow the event inventory              | 409, confirmation status, cancellation timestamp and inventory unchanged          |
| Maximum price times maximum tickets                         | Exact total `21474836469978525163.53`                                             |

Tests also checked that a later price edit leaves a receipt unchanged, that an administrator cannot cancel another person's tickets, and that confirmed and cancelled bookings remain visible to their owner.

## Real browser verification

Headless Chrome ran against Vite, the Express demo API and a new password-protected, loopback-only PostgreSQL database with the existing migration. These checks used the real application without mocked responses.

1. Registered and signed in a new regular user. Viewed nine events, narrowed them to one using name, venue, category and price, then reset the filters.
2. Booked two tickets for ₹2,999.90 and observed seats fall from 86 to 84. Opened My bookings, confirmed cancellation and checked that availability returned to 86.
3. Signed in as the demo administrator. Confirmed a booking-history deletion conflict after cancellation. Created an event with seven seats, edited it, added five seats, verified twelve and deleted the eligible event.
4. Verified no horizontal page overflow on the 390 × 844 discovery view and 360 × 800 management view. Captured [seven real screenshots](README.md#screenshots) including 1440 × 1024 desktop screens.

The first walkthrough stopped because the automation matched both a hidden search field and the visible editor field. Scoping the selector to the open dialog allowed the full walkthrough to pass. No application assertion was relaxed.

A separate provisioning check initially stopped on an undefined variable in the temporary automation. After fixing the harness, the command refused an existing USER and a wrong administrator password. A database read confirmed the USER role was unchanged and the demo still contained nine events after repeated startup.

## Build and quality checks

- Prisma schema validation and client generation passed.
- TypeScript type checking and ESLint passed in both workspaces.
- Prettier checked the repository and reported that all matched files use its code style.
- The Vite production build and backend TypeScript compilation passed.

## Reproduction

Follow the [installation and isolation instructions](README.md#testing-and-verification). Run these commands from the repository root with the test branch ready.

```sh
npm run prisma:validate
npm run prisma:generate
npm test --workspace backend
npm test --workspace frontend
npm run typecheck
npm run lint
npm run build
npm run format:check
```

Use `npm test --workspace backend -- --reporter=verbose` for individual backend cases. Run `npm run test:unit` or `npm run test:integration` to select a suite. For browser reproduction, follow the [demo instructions](README.md#local-admin-demo) and the four walkthrough steps above. Browser automation used temporary Playwright tooling outside the project.

## Verification limits

These are functional and concurrency checks on specific configurations. They do not establish production throughput, cross-browser compatibility or complete accessibility. PostgreSQL's Node driver emitted a warning about future SSL mode semantics. The checks passed with the existing settings. Review the connection provider's TLS settings before upgrading the driver and use explicit `verify-full` where appropriate.
