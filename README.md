<p align="center"><img src="docs/banner.svg" alt="Enterprise Full-Stack Starter — a reference app for role-based approval workflows" width="100%" /></p>

A reference full-stack application for an approval workflow: employees submit expense claims, their manager approves or rejects them, finance pays them, and every step is recorded. The domain is small on purpose, so the engineering around it stays visible: authentication, role and ownership rules, concurrency, validation, error handling, observability, and tests at every level.

<p align="center"><img src="docs/screenshots/claim-detail.png" alt="A paid claim with its history: created and submitted by Erin, approved by Maya, paid by Farah" width="100%" /></p>

<table>
<tr>
<td width="68%"><img src="docs/screenshots/approvals.png" alt="Maya's approvals page, filtered to claims awaiting approval" /></td>
<td width="32%"><img src="docs/screenshots/mobile-approvals.png" alt="The approvals list on a phone, shown as cards" /></td>
</tr>
</table>

<sub>Screenshots captured by the Playwright suite against seeded demo data.</sub>

## What it demonstrates

| Area | Implementation |
| --- | --- |
| Authentication | Session JWT in an `httpOnly`, `SameSite=Strict` cookie; scrypt password hashing; login rate limit; logout revokes the session server-side (not just the cookie) |
| Authorization | Role guard for coarse access, plus a pure, unit-tested policy for ownership and separation of duties; hidden records answer 404, not 403 |
| Domain rules | Explicit state machine (draft → submitted → approved → paid, or rejected and resubmitted); a rejection needs a reason |
| Concurrency | Every change names the version it read; stale writes get 409, and two racing approvals cannot both win |
| Data integrity | Money as integer cents; PostgreSQL CHECK constraints; an append-only audit table enforced by a trigger |
| API design | REST with consistent RFC 9457 problem responses, request ids, input whitelisting, OpenAPI docs at `/api/docs` |
| Frontend | Angular 22 standalone components with signals, NgRx SignalStore, typed reactive forms, lazy-loaded routes, role-aware navigation |
| Accessibility | Labelled controls, error messages tied to fields, skip link, focus styles, native `<dialog>`; axe checks in the end-to-end suite and template lint rules |
| Observability | Structured JSON logs in production, request ids end to end, optional OpenTelemetry tracing (Jaeger in Docker Compose) |
| Delivery | Multi-stage Docker images (non-root API, nginx web), one-command stack, CI with unit, integration, end-to-end and image builds |

## Who can do what

| Action | Employee | Manager | Finance | Admin |
| --- | :---: | :---: | :---: | :---: |
| Create, edit, submit **own** claims | ✓ | ✓ | ✓ | ✓ |
| See a claim | own | own + direct reports' | all | all |
| Approve or reject | – | direct reports' only | – | – |
| Mark approved claims paid | – | – | others' only | – |
| Manage users | – | – | – | ✓ |

Nobody approves or pays their own claim. The API enforces every rule; the interface only hides what a role cannot use.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    W["Angular 22<br/>SignalStore · lazy routes"]
  end
  subgraph Server
    N["nginx<br/>static files + /api proxy"]
    subgraph API["NestJS API"]
      G["Guards<br/>origin · rate limit · session · role"]
      C["Controllers<br/>DTO validation"]
      P["Claim policy<br/>pure functions"]
      S["Services<br/>transactions"]
      F["Problem filter<br/>RFC 9457"]
    end
  end
  DB[("PostgreSQL 17<br/>constraints · audit trigger")]
  O["OTLP collector<br/>(optional)"]

  W -- "same origin, session cookie" --> N
  N --> G --> C --> S
  C -.-> P
  S -.-> P
  S --> DB
  API -. traces .-> O
```

### Data model

```mermaid
erDiagram
  users ||--o{ users : "manages"
  users ||--o{ claims : "owns"
  claims ||--o{ claim_events : "history (append-only)"
  users ||--o{ claim_events : "acted"
  users { uuid id PK
    text email UK
    Role role
    uuid manager_id FK
    int session_version }
  claims { uuid id PK
    uuid owner_id FK
    int amount_cents "CHECK > 0"
    char currency "CHECK ISO 4217"
    ClaimStatus status
    int version }
  claim_events { uuid id PK
    uuid claim_id FK
    uuid actor_id FK
    ClaimStatus from_status
    ClaimStatus to_status
    text note }
```

### API

| Method | Path | Who |
| --- | --- | --- |
| `POST` | `/api/auth/login`, `/api/auth/logout` · `GET /api/auth/me` | anyone / signed in |
| `GET` | `/api/claims?scope=mine\|team\|all&status=&page=` | team: managers · all: finance, admin |
| `POST` | `/api/claims` | signed in (creates a draft) |
| `GET` · `PATCH` · `DELETE` | `/api/claims/:id` | see the table above; edit and delete need `version` |
| `POST` | `/api/claims/:id/submit` · `approve` · `reject` · `pay` | owner · manager · manager · finance |
| `GET` | `/api/claims/:id/events` | anyone who can see the claim |
| `GET` · `POST` · `PATCH` | `/api/users` · `GET /api/users/reports` | admin · managers |
| `GET` | `/api/health` | public |

Full schema and try-it-out at `http://localhost:3000/api/docs` when the API runs.

## Run it

Requires Node 24, pnpm 9 and Docker.

```sh
cp .env.example .env        # then set POSTGRES_PASSWORD and a long JWT_SECRET
pnpm install
pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev                    # API on :3000, app on http://localhost:4200
```

Sign in as `erin.employee@example.com`, `maya.manager@example.com`, `farah.finance@example.com` or `alex.admin@example.com`, all with the local demo password `demo-password-123` (shown on the login page).

**Everything in containers:**

```sh
docker compose --profile app up --build -d                       # http://localhost:8088
docker compose --profile app run --rm migrate npx tsx prisma/seed.ts   # demo data
docker compose --profile tracing up -d                           # Jaeger UI on :16686
```

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection |
| `TEST_DATABASE_URL` | Integration and e2e tests; the name must end in `_test` or the tests refuse to run |
| `JWT_SECRET` | Signs session tokens; at least 32 characters (validated at startup) |
| `WEB_ORIGIN` | The web app's origin, for CORS and the cross-site request check |
| `SESSION_MINUTES` | Session length (default 480) |
| `LOGIN_ATTEMPTS_PER_MINUTE` | Login rate limit per client (default 5) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Enables tracing when set |

## Tests

```sh
pnpm check              # format, lint, typecheck, unit tests (API + web), builds
pnpm db:test:up
pnpm test:integration   # 19 API tests against a real PostgreSQL test database
pnpm test:e2e           # 5 Playwright journeys, with axe accessibility checks
```

| Level | What is covered |
| --- | --- |
| Unit (API, 10) | Claim policy: visibility, editing, every transition, separation of duties; password hashing |
| Unit (web, 11) | Amount parsing without floating-point errors, redirect safety, role guard, SignalStore paging, stale-response handling, error messages |
| Integration (19) | Login and cookies, session revocation, deactivation, rate limit; full approval flow; 404 for hidden claims; stale versions; racing approvals; validation; scoped listings; cascade delete; origin check; database constraints and the append-only trigger; user administration and reporting loops |
| End to end (5) | Employee → manager → finance through the UI; rejection and resubmission; role-based navigation backed by a 403 from the API; form validation messages; axe scan of every page and no sideways scrolling at phone width |

## Design decisions

- **Rules as pure functions.** `claim-policy.ts` decides visibility, edit rights and transitions with no framework or database, so the whole rule set is unit-tested directly and every endpoint asks the same function. The UI shows the actions the API returns rather than re-deriving them.
- **Sessions in a cookie, revocable.** An `httpOnly` cookie keeps the token away from page scripts; `SameSite=Strict` plus an origin check covers cross-site requests. A per-user session version in the token lets logout (and deactivation) take effect immediately, at the cost of one user lookup per request.
- **Optimistic concurrency instead of locks.** Each update is `UPDATE … WHERE id = ? AND version = ? AND status IN (…)`: correct under concurrent approvals without holding locks, and the client gets a clear "reload" message.
- **The database as the last line of defence.** Positive amounts, valid currencies and an append-only audit table are enforced by PostgreSQL, so a bug or a manual query cannot quietly break them.
- **404 for what you may not see.** Answering 403 would confirm a claim exists; 404 does not.
- **scrypt over bcrypt/argon2.** Built into Node, memory-hard, and no native module to compile in Docker or CI.
- **Same-origin deployment.** nginx serves the app and proxies `/api`, so the strict cookie works without CORS credentials in production.

## Known limitations

- Single currency per claim and no exchange rates; no receipt uploads.
- The login rate limit and throttling are in memory (one API instance); several instances would need a shared store such as Redis.
- Sessions require a user lookup per request (the price of immediate revocation).
- No email notifications; approvers find work on their Approvals page.
- The API image is about 600 MB (Node base image plus OpenTelemetry, Swagger UI and the Prisma runtime); a distroless base or bundling could shrink it.
- Not deployed publicly; runs locally or in Docker.

## Project structure

```
apps/api/        NestJS: auth, claims (policy, service, controller), users, health; prisma/ schema, migrations, seed
apps/web/        Angular: core (API client, auth store, guards), claims store, pages, ui
e2e/             Playwright journeys and axe checks against the real stack
docker-compose.yml, apps/*/Dockerfile, .github/workflows/ci.yml
```

## Author

Built by [Pathan Sharuk Khan](https://github.com/sharukkhan080) as an independent reference project. All names and data are synthetic.
