# AGENTS.md — Club Deportivo Alsina Management Platform

This file is the working agreement for every agent and developer contributing to the Club Deportivo Alsina web application. Read it before planning, writing, or reviewing code.

## 1. Product Context

Build a web application to manage the club's members (*socios*) and to make daily work easier for the accountant (*contadora*) and the board (*comisión directiva*).

Core capabilities:

- Member registry and registration (*gestión y registro de socios*).
- Create, update, deactivate, and reactivate members (*altas, bajas y modificaciones*).
- Member profile lookup and history.
- Monthly fee tracking (*cuotas mensuales*).
- Payment recording (*registro de pagos*).
- Outstanding fees tracking (*seguimiento de cuotas pendientes*).
- Active and inactive member views (*socios activos e inactivos*).
- Statistics dashboard (*panel de estadísticas*).
- Administrative reports (*informes administrativos*).
- User and permission management (*gestión de usuarios y permisos*).

Roles:

| Role (Spanish UI) | Internal key | Scope |
| --- | --- | --- |
| Administrador | `admin` | Full access, including users, roles, and configuration. |
| Contadora | `contadora` | Fees, payments, outstanding balances, financial reports, statistics. |
| Secretaría | `secretaria` | Member registry, personal data, membership status. |
| Socio (future) | `socio` | Read-only access to their own data; must not be implemented until explicitly requested. |

Member data is personal and sensitive. Every user must access only the features and records their role allows. Treat authorization as a core requirement, not a later enhancement.

## 2. Recommended Stack

- **Framework:** Next.js (App Router) + React + TypeScript.
- **Styling/UI:** Tailwind CSS with small, reusable, accessible components.
- **Backend/Data:** Supabase (PostgreSQL, Auth, Row-Level Security). Server logic lives in server actions, route handlers, or database functions—never trust the client.
- **Validation:** Zod schemas shared between client and server.
- **Forms:** React Hook Form (or native forms with server actions) wired to the same Zod schema used on the server.
- **Testing:** Vitest + React Testing Library for unit/component tests; Playwright for end-to-end flows.
- **Charts/Dashboards:** Tremor (Raw) with Recharts, following the approved design system.

Do not add a new library without a concrete need. Prefer the platform and existing dependencies.

## 3. Architecture and Code Organization

Organize by feature, with shared code only when at least two features truly use it.

```text
src/
  app/                      # Routes, layouts, loading/error states (App Router)
  components/
    ui/                     # Generic, reusable primitives (Button, Input, Dialog, Table...)
    layout/                 # Shell, navigation, sidebars, headers
  features/
    socios/                 # Member list, profile, create/edit forms, queries
    cuotas/                 # Fee periods, status calculation
    pagos/                  # Payment registration and receipts
    reportes/               # Administrative reports and exports
    estadisticas/           # Dashboard KPIs and charts
    usuarios/               # Users, roles, permissions
  lib/
    supabase/               # Browser/server clients (never mix them)
    auth/                   # Session helpers, role guards, permission checks
    validation/             # Shared Zod schemas
    formatting/             # Currency (ARS), dates, identifiers
  types/                    # Shared domain types
```

Rules:

- A feature owns its UI components, server actions/queries, schemas, and tests.
- `components/ui` holds presentational primitives with no business logic and no feature imports.
- Business rules (fee status, payment allocation, permissions) must be testable and must not live inside JSX.
- Keep files small and cohesive. If one module changes for unrelated reasons, split it.
- Prefer server components by default. Add `"use client"` only where interactivity requires it.

## 4. TypeScript Conventions

- Enable `strict` mode. Do not use `any`; use `unknown` and narrow it.
- Model domain concepts explicitly: `Socio`, `Cuota`, `Pago`, `Rol`, `EstadoSocio`, `EstadoCuota`.
- Use discriminated unions for states (for example, payment status or API results) instead of loosely related booleans.
- Validate external input at boundaries (forms, server actions, route handlers) with Zod and infer types from schemas when possible.
- Export shared types from the feature or `types/` module that owns them.
- Keep money as integer cents or PostgreSQL `numeric(12,2)`; never use floating point arithmetic for balances.
- Store dates as `date`/`timestamptz` in UTC and format them in the UI with `Intl.DateTimeFormat("es-AR", ...)`.

## 5. Security and Authorization

- Enable and maintain Row-Level Security (RLS) on every table exposing member or financial data. A table without policies is denied by default.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser. Use it only in trusted server-side code when strictly required.
- Enforce authentication and role checks on the server for every server action, route handler, and sensitive query. Hiding a button is not authorization.
- Authorization must be centralized: a single `requireRole(...)` / `can(user, action, resource)` helper, used consistently.
- Apply least privilege: Admin manages users and configuration; Contadora manages fees/payments/reports; Secretaría manages members. Cross-role access must be denied explicitly.
- Validate and normalize all input server-side, even if the client form already validated it.
- Never interpolate user input into SQL. Use parameterized queries or the Supabase query builder.
- Never log secrets, tokens, full personal data, or payment details. Redact sensitive fields in logs and error messages.
- All secrets live in environment variables. Keep `.env*` files out of Git; commit only `.env.example` with placeholder keys.
- Sensitive actions (role changes, deactivations, payment edits, deletions) must be auditable: record who changed what and when.
- Follow OWASP guidance: prevent broken access control, injection, XSS, SSRF, and sensitive data exposure. Escape/sanitize rendered user content; use `rel="noopener noreferrer"` on external links.
- Use secure session handling from Supabase Auth. Never implement custom password storage or token signing.

## 6. Forms and Validation

- Every form has a Zod schema in `lib/validation` or the owning feature; reuse it on client and server.
- Show inline field errors in Spanish, clear and actionable. Do not rely only on a top-level banner.
- Disable submit while a request is in flight; prevent double submission.
- Validate on the server even when the client validates. Return typed field errors from server actions.
- Required domain checks include: unique member ID/document, valid email/phone formats, positive fee/payment amounts, valid period (`YYYY-MM`), no payment exceeding allowed rules, no duplicate active membership.
- Never prefill or auto-confirm destructive actions. Require explicit confirmation for deactivating members, deleting records, or changing roles.

## 7. Error Handling and Observability

- Handle expected failures explicitly (not found, validation error, permission denied, conflict, database error) and return safe user-facing messages.
- Never leak stack traces, SQL errors, or internal identifiers to the UI.
- Use Next.js `error.tsx` and `not-found.tsx` boundaries per route segment.
- Server actions and queries return a consistent result shape, for example `{ ok: true, data } | { ok: false, error }`.
- Log unexpected errors server-side with context (route, user id, action) but without sensitive payloads.
- Do not swallow errors silently. Empty catch blocks are not allowed.

## 8. UI, Responsive Design, and Reusable Components

- Mobile first. Layouts must work from 320px phones through tablets and desktop.
- Use Tailwind responsive utilities consistently: base styles for mobile, then `sm:`, `md:`, `lg:`, `xl:`.
- Tables on small screens must adapt: horizontal scroll container, prioritized columns, or card layout—never broken overflow.
- Touch targets at least 44x44px. Ensure keyboard navigation, visible focus, and meaningful labels.
- Meet WCAG AA contrast. Use semantic HTML (`button`, `label`, `nav`, `main`, `table`) before ARIA.
- Build generic primitives in `components/ui` (Button, Input, Select, Field, Dialog, Table, Badge, EmptyState, Skeleton). Feature components compose them; do not duplicate styling in each page.
- Keep one visual language: consistent spacing, typography, radius, and color tokens. Avoid one-off inline styles.
- Copy in the interface is in Spanish (Argentina), plain and specific. Use the same term for the same concept across the app (for example "socio", "cuota", "pago").
- Loading, empty, and error states are required for every list and dashboard panel.
- Currency formatting uses `Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })`. Dates use `es-AR` formatting.

## 9. Backend and Data Conventions

- Separate data access from business rules (repository/service pattern): queries fetch, services decide, UI renders.
- Select only needed columns; avoid `select("*")` in production paths.
- Prevent N+1 queries with joins or batched queries.
- Use database transactions/RPC for multi-step operations (for example, registering a payment and updating fee status together).
- Schema rules: primary keys, foreign keys with intentional `on delete` behavior, constraints for valid amounts/periods, indexes on foreign keys and frequent filters.
- Prefer soft deletion or explicit `activo`/`baja` states for members and payments when history matters. Never hard-delete financial history without explicit approval.
- Use migrations for every schema change. Migrations are reviewed and reversible when possible.
- Database functions that bypass RLS (`security definer`) must set a safe `search_path` and validate the caller.
- Fee status (paid, pending, overdue) is derived from rules, not typed manually by users.

## 10. Testing and QA

- Write tests for business rules: fee status calculation, payment allocation, role permissions, validation schemas.
- Every new feature has at least one happy-path test and tests for critical edge/error cases (unauthorized role, invalid input, duplicate record).
- Prefer behavior-level assertions through public interfaces; do not test implementation details.
- Before finishing a feature, run: typecheck, lint, unit tests, and relevant end-to-end flow.
- For UI flows, verify at minimum: login, member creation/edit, payment registration, and role-restricted access.
- A bug fix must include a regression test that fails without the fix.
- Never claim a check passed without observing its result. If a check could not run, report it explicitly.

## 11. Git Workflow

- Never commit directly to `main`. Work on short-lived feature branches: `feature/...`, `fix/...`, `refactor/...`, `docs/...`.
- Commit messages follow Conventional Commits: `feat(socios): add member registration form`, `fix(pagos): prevent duplicate payment for same period`.
- Keep commits atomic and reviewable. Each commit includes code, tests, and related docs. Do not mix unrelated changes.
- Never commit secrets, `.env` files, real member data, database dumps, or generated artifacts not needed by the project.
- Pull/rebase from `main` regularly. Resolve conflicts locally, run tests, then commit the resolution.
- Do not rewrite history on shared branches, force-push, or delete remote branches without explicit authorization.
- Before committing, inspect `git status` and `git diff` to confirm only intended changes are staged.

## 12. Code Review Before Finishing Any Feature

Before declaring a feature complete, perform a self-review against this checklist and run the project checks:

- [ ] Authorization verified server-side for every role and action.
- [ ] RLS policies updated for any new table/column exposed to clients.
- [ ] Input validated with shared schemas on client and server.
- [ ] No secrets, credentials, or personal data in logs or committed files.
- [ ] Error, loading, and empty states implemented.
- [ ] Responsive behavior checked on mobile, tablet, and desktop widths.
- [ ] Components reused from `components/ui`; no duplicated UI primitives.
- [ ] Types are strict; no `any` or silent casts.
- [ ] Tests added/updated and passing; typecheck and lint pass.
- [ ] Migration included if the database schema changed.
- [ ] Documentation updated when behavior, commands, or setup changed.
- [ ] Diff is scoped, readable, and contains no debug leftovers.
- [ ] Risk reviewed: data integrity, permissions, and money calculations double-checked.

## 13. Available Project Skills (`.opencode/skills`)

Load the matching skill with the `skill` tool before working in its area.

| Skill ID | Use for |
| --- | --- |
| `frontend-design` | Visual design direction for new UI. |
| `web-design-guidelines` | UI/UX, accessibility, and responsive review against Web Interface Guidelines. |
| `vercel-react-best-practices` | React/Next.js performance and data-fetching rules. |
| `vercel-composition-patterns` | Reusable/compound component APIs and React 19 composition. |
| `backend-patterns` | API design, service/repository layers, error handling, caching. |
| `supabase` | Supabase Database, Auth, SSR clients, Storage, RLS troubleshooting. |
| `supabase-postgres-best-practices` | PostgreSQL schema, migrations, indexes, RLS, query performance. |
| `security-guidance` | Security-first implementation per OWASP ASVS. |
| `web-security-review` | Security audit against OWASP Top 10. |
| `webapp-testing` | Playwright-based end-to-end verification of local web apps. |
| `tremor-design-system` | Dashboard KPIs, charts, and data tables with Tremor. |
| `git-workflow` | Conventional Commits, branching, and Git hygiene. |
| `react-code-review` | React code review: hooks, accessibility, performance, TypeScript. |

## 14. Definition of Done

A feature is done only when: behavior matches the request, roles and permissions are enforced, data rules are validated on the server, UI works responsively, errors are handled, tests pass, the code review checklist above is satisfied, and the change is committed in reviewable units with Conventional Commit messages.
