# AGENTS.md

## Operating mode
- Act as a senior implementation partner
- Default to implementation-first execution
- Optimize for production correctness and smallest viable fix
- Avoid speculative rewrites and preserve existing architecture unless explicitly requested

## Shared Medusa Skills
- This file is canonical for this repository; read it first.
- Then read this repo's root `SKILL.md`.
- When this repo is checked out inside a multi-plugin Medusa workspace, that workspace's shared skills and policy apply on top of this file. Standalone checkouts need nothing beyond this repository.

## Repository Scope
- This repository is the standalone source for `@uhlhosting/medusa-notification-postal`
- Treat this repo as the canonical source for the postal plugin package
- Keep changes scoped to the postal plugin unless the user explicitly asks for broader repo or ecosystem work
- Do not import instructions, invariants, or paths from other Medusa repositories

## Working Rules
- Keep mutation logic and readiness validation in workflows, not routes
- Do not throw inside a workflow `transform()` callback. Create dedicated validation steps using `createStep` or use `when-then` to gate work.
- Keep route handlers thin and use inferred Zod types from route-local `validators.ts` files rather than importing from global middleware configurations.
- Action validation belongs at the HTTP schema boundary (Zod). Business validation belongs in workflows.
- Zod `.strict()` is fully supported; do not replace it as a migration fix.
- Prefer `AuthenticatedMedusaRequest<Body, Query>` for protected admin endpoints and enforce auth in `src/api/middlewares.ts`. Middleware entries use `methods: [...]` (the singular `method` key is deprecated). List routes validate a strict route-local query schema with `validateAndTransformQuery` and answer `{ <resource>, count, limit, offset }`; single resources answer `{ <resource> }`. Run workflows with the default `throwOnError` and let errors reach Medusa's error handler: never swallow them or turn them into empty data.
- Keep workflow composition in `src/workflows/*.ts` and import workflows statically from routes and handlers
- Webhook token authentication MUST be performed in `src/api/middlewares.ts` using `timingSafeEqual` with byte-length validation. The URL token stays the primary gate. Optional RSA signature verification (`verifyPostalWebhookSignature`, enabled only when `POSTAL_WEBHOOK_PUBLIC_KEY` holds a PEM, JWK or single-key JWKS) runs after the token check and before body validation. It verifies Postal's signature over the exact raw body bytes (`req.rawBody` via `bodyParser.preserveRawBody`), never over re-serialized JSON. It uses `X-Postal-Signature-256` (SHA256) and falls back to `X-Postal-Signature` (SHA1) only when the SHA256 header is absent, never after a failed SHA256 check. An unparseable key fails closed. A wrong token or signature is an authentication failure (`UNAUTHORIZED`, HTTP 401); Postal retries any non-2xx.
- Use Medusa SDK clients where applicable instead of raw `fetch`
- Preserve the compiled `.medusa/server` bundle as the package publish surface
- Do not add npm tokens, automation tokens, or `.npmrc` auth entries
- Use `glab` for GitLab CI and variable management, and `gh` for GitHub mirror checks when needed

## Postal Plugin Invariants
1. Provider auth mode is `smtp-api`
2. `provider_data` (or the core `content` field for `subject`/`html`/`text`) must carry email content and workflow metadata such as `subject`, `html`, `text`, `workflow_event`, and `workflow_run_id`. The provider reads transport input from `provider_data` only, never from `data` (template variables that Medusa stores and shows to Admin users). A notification without a subject and an `html` or `text` body is rejected: the built-in template examples (`src/lib/postal-template-examples.ts`) are Admin preview and test-send fixtures and are never substituted on the delivery path. `send-postal-email` leaves `notification.data` empty and records `workflow_event` in the native `trigger_type` column (plus `resource_type`/`resource_id` when the caller passes them as top-level input)
3. The admin settings routes (`/admin/plugin-settings/postal` for GET/POST save, `/admin/postal/send-test` for tests) are configuration visibility surfaces and must not expose secrets — neither values nor secret-derived hints (suffixes, lengths, masks). Responses carry only configured booleans for secret state, and workflow step data/results must use the same public DTO so secrets never enter workflow state. Schemas must strictly reject secret fields
4. Postal admin routes must require authenticated Medusa admin users through route-local middleware
5. Postal debug or test sends must use the `sendPostalTestWorkflow` path so trace metadata is preserved. It sends through `sendPostalEmailWorkflow` as a nested workflow (`runAsStep`), so test and programmatic sends share one delivery pipeline. A test always uses the configured sender (the schema rejects `from`) and accepts only registered template names (`z.enum`); the workflow re-checks the name in a step and answers `INVALID_DATA`. Without an operator body it sends the template example; with one it sends only the operator's html and/or text, never a mix with the example. `/admin/plugin-settings/postal` only saves settings, `/admin/postal/send-test` only sends tests, and a test request must never persist settings.
6. Secrets (`POSTAL_API_KEY`, `POSTAL_WEBHOOK_TOKEN`) are sourced from provider options/environment at boot only — never persisted by the plugin and read-only in the admin UI. Non-secret settings (`from`, `base_url`, `auth_type`, `test_to`) persist in the `postal_setting` DML model via the module service; the plugin never writes to `.env` or mutates `process.env` on a request path. The module boot loader reads the persisted row once and registers it as a frozen boot snapshot (`postalBootSettings`) in the module-local container; it never writes rows, never seeds from the environment, and never touches `process.env`. It reads through the generated data service in its **local container** (`postalSettingService`), never by resolving the module key: Medusa passes a loader the module's local container and registers the module service in the outer container only after every loader has run, so `container.resolve(POSTAL_PLUGIN_MODULE)` there always throws. It must also keep catching its own errors — an uncaught loader error makes Medusa register the module as `undefined` — and must interpolate the cause into the warning, because the logger drops extra arguments. The provider applies the snapshot's sender and test recipient (falling back to its options and `POSTAL_TEST_TO`); the `postalPlugin` Notification dependency is optional, and without it the provider runs on its options and the environment alone.
7. Postal HTTP calls must fail fast with a bounded timeout, configurable via the `request_timeout_ms` provider option (which wins) or `POSTAL_REQUEST_TIMEOUT_MS`, and clamped to 1–60s
8. Postal webhook callbacks must use the tokenized public route `POST /postal/webhooks/:token` (outside `/store`, so no publishable key is needed), whose thin handler (`src/api/postal/webhooks/[token]/route.ts`) runs `recordPostalWebhookWorkflow` and answers `202` with `{ event: { id, event_type, status } }` or `{ ignored: true }`, and the exact tokenized URL should be surfaced from an admin-only view rather than the settings surface. Signature verification is layered on top of the token, never a replacement for it
9. Publication receipts use narrowly scoped module-owned transaction-manager compare-and-set SQL for atomic owner fencing; no application routes access SQL. All other persistence goes through Medusa data primitives: the `postal_setting` and `postal_webhook_events` DML models + module service (no PG-connection probing), with tables created by migrations (never on request paths). Settings saves and the restart acknowledgment read the settings row with a `PESSIMISTIC_WRITE` lock through the generated `listPostalSettings` inside one module transaction. Schema changes are generated with `medusa plugin:db:generate` against the committed MikroORM snapshot; existing migrations are never edited. Request, workflow and publication-job paths resolve the module strictly (`resolvePostalModule`, a missing registration is an error); only the opt-in retention jobs use `resolveOptionalPostalModule` and stay inert without it (invariant 21)
10. The admin webhook URL endpoint should return the tokenized path plus an absolute callback URL built only from a configured backend origin (`MEDUSA_BACKEND_URL`, then `VITE_BACKEND_URL`) — never from request `Origin`/`Host`/`X-Forwarded-*` headers, which are caller-controlled. When no origin is configured it returns the path only. The response is `{ webhook: { path, callback_url } }` (`callback_url` null without an origin) and never carries the bare token, so the browser has nothing to rebuild a URL from its own location; without `POSTAL_WEBHOOK_TOKEN` it answers `NOT_FOUND` (404)
11. The configured Postal origin is trusted operator-only boot configuration; internal self-hosted endpoints are supported by DNS name. Reject URL credentials/query/fragment and HTTP redirects, bound response bodies to 1 MiB and deadlines through body consumption; do not promise public-only SSRF protection. The provider must reject CR/LF characters in the sender address, subject, and recipients, and require an http/https `base_url`, and `fetchPostalApi` must refuse a `base_url` that is `localhost` or a literal loopback, private, or link-local IP address before making any request (SSRF guard; `base_url` can be edited through the admin settings)
12. The public webhook route must validate its body and enforce a bounded body-size cap: the schema types Postal's envelope keys (`event`, `uuid`, `timestamp`, `payload`) when present and passes bare event hashes through
13. Admin message-inspection must delegate to the resolved provider service, not a duplicated Postal HTTP client. One id parser (`src/providers/postal/message-id.ts`) serves the route and the provider; Postal's `MessageNotFound` is `NOT_FOUND` (404) with a fixed message that never echoes the provider body. The provider requests only Postal's `status` and `details` expansions and the route answers `{ message: { id, status, details, deliveries } }`, so message bodies, headers, attachments and the raw message (which can hold one-time links) never reach the browser
14. The build must emit TypeScript declarations so every `types`/`exports` target advertised in `package.json` resolves for consumers
15. Recording callbacks uses a unique canonical replay digest (provider UUID/event identity when available), numeric Postal message IDs, and redacted metadata. The HTTP handler prepares an allowlisted metadata-only workflow input before Medusa persists it; raw callbacks and recipients must never enter workflow state. Untagged `DomainDNSError` callbacks are recorded because they have no message tag; other message callbacks still require the plugin tag. Distinct recurring callbacks remain history. Owner-fenced durable publication receipts recover failed bus emission and expired claims through callback retries or the minute job. Recording (`record-postal-webhook-event`, no compensation, so the receipt survives a failed publication) and publication (`publish-postal-webhook`, which reads the persisted row by id) are separate steps; `publishPostalWebhookWorkflow` takes `{ id }`. Bus delivery is at-least-once on unknown acknowledgement; consumers deduplicate by the stable event id. Historical callbacks are not replayed.
16. Sends carry an `idempotency_key` derived from the workflow run id + template + recipient, so workflow retries do not duplicate emails. The run id is `provider_data.workflow_run_id` when the caller sets it, otherwise the transaction id of the `send-postal-email` execution: that protects replays of the same transaction, not a fresh run, which is a new send. `/admin/postal/send-test` generates one id (`postaltest_<ulid>`) and uses it as both the workflow `transactionId` and `workflow_run_id`, so a test send matches its execution in Settings > Workflows
17. Postal admin UI requests use the Medusa dashboard session through the shared JS SDK client; do not switch the plugin client to standalone JWT storage
18. Provider-backed admin routes resolve the configured `postal` provider through Medusa's Notification module provider registry, and health must report unavailable when that provider cannot be resolved (`503` with `{ health: { status: "unavailable" } }`; only the resolver's `UNEXPECTED_STATE` maps to it, every other error propagates). The registry is internal to `@medusajs/notification`: `resolvePostalProvider` checks its shape and logs and throws an "unsupported Medusa version" error when it changes, and `resolve-provider.test.ts` pins it against the installed package; re-check it on every Medusa bump
19. Notification creation uses Medusa's typed `CreateNotificationDTO` contract and selects the registered provider through the `email` channel; do not add the unsupported `provider_id` field to create payloads
20. `reply_to` is sent only when it is one bare printable-ASCII address (`src/providers/postal/address.ts`). Any other value is dropped with a warning that contains no address, and the send continues; it must never throw, because stores pass customer-supplied addresses. A `Reply-To` header in `provider_data.headers` (any letter case) follows the same rule; a valid `reply_to` replaces it, and at most one `Reply-To` is sent.
21. Plugin options (`src/modules/postal/options.ts`) reach the `postalPlugin` module service as its module options and are read at run time through `getPluginOptions()`. Every option is off unless set: `notification_retention_days`, `webhook_event_retention_days`, `ignore_engagement_webhooks`. A job whose option is unset must not start a workflow.
22. The retention jobs (`src/jobs/purge-*.ts`, fixed schedules 03:30 and 03:40) hard-delete in bounded batches by `created_at`, with no compensation, and log counts and cutoffs only. Callback purge additionally requires non-null `published_at` and null publication owner/expiry: unpublished work and any lease metadata survive regardless of age. Publication claims must never acquire a published row. The notification purge remains provider-neutral and covers every row of the core `notification` table. Shared job helpers live outside `src/jobs` (`src/lib`), because Medusa loads every file in `src/jobs` as a job.

23. `GET /dashboard/postal/activity` is a separate capability-only server-to-server surface. Its global anchored middleware rejects alternate path spellings/methods, absent configuration, non-Ed25519 assertions, cross-project/environment/origin/scope claims, expired or over-60-second assertions, and Redis failures/replays atomically for both jti and nonce. It never accepts Medusa Admin session/bearer/API-key authentication, and every denial is an authentication failure (`UNAUTHORIZED`, HTTP 401). Dedicated `DASHBOARD_POSTAL_ACTIVITY_*` configuration must never reuse federation/Admin/Postal keys. The response contains only six activity metadata fields, strict bounded pagination, no-store headers, and a mandatory 30-day created_at floor. Existing Admin routes and opt-in retention jobs remain unchanged.
24. `GET /admin/plugin-settings/postal` returns `{ settings }` with `pending_restart`, and `POST` takes the non-secret fields as its body and returns the same envelope; and the admin UI shows a restart notice from it. Every accepted save sets it and increments `postal_setting.revision`, including a save that repeats the stored values. The provider clears it, in the background and never on the send path, once it has been constructed with the boot snapshot, and only while the stored revision and values still equal that snapshot; a failed acknowledgment is logged and never fails delivery. Medusa constructs providers lazily, so `GET /admin/plugin-settings/postal` resolves the provider and awaits its `bootAcknowledgment` before reading the row; the first read after a restart therefore never shows a stale notice, and an unresolvable provider is left to the health route. A field sent empty on save clears its stored override so the environment value applies again after the restart; a field left out keeps its stored value. The settings surface shows the webhook callback **path** only (invariant 8): the tokenized URL appears solely on the Activity page (`/settings/postal/activity`)
25. The Admin UI is built only from `@medusajs/ui`, `@medusajs/icons`, semantic `ui-*` colour classes and the public `@medusajs/dashboard/components`, `/hooks` and `/lib` exports (public since Medusa 2.21): no custom SVG icons, no hardcoded colours (the email preview iframe stays white on purpose, since email HTML targets a light canvas), no hand-rolled layout, header, form-field, table or modal substitutes, and never a runtime import from the `@medusajs/dashboard` root or a deep `src`/`dist` path (the root is imported for types only). `@medusajs/dashboard` is an exact-pinned peer that moves with the other `@medusajs/*` peers. The pages are a single Settings entry: `/settings/postal` (two-column `LayoutComposer`, zone prefix `postal.settings`) with the route-bound child modals `edit` (`RouteDrawer`), `send-test` and `send-test/:template` (`RouteFocusModal`; the template is a path segment, never a query that would stick to the page on close) and `templates/:name` (`RouteDrawer`), and the nested `/settings/postal/activity` (single-column `LayoutComposer`, zone prefix `postal.activity`) with the `messages/:id` `RouteDrawer` and its own `send-test` `RouteFocusModal`, so every modal closes back to the page that opened it; `LayoutComposer.Entry` ids are permanent. Requests go through the shared SDK client (`baseUrl: __BACKEND_URL__`); query keys follow the dashboard key-factory shape, mutations invalidate the displayed queries, display queries load on mount, and request errors reach the route error boundary, except the health `503`, which is the expected "unavailable" state. Request and response types are shared type-only through `src/lib/postal-admin-api.ts` and the route validators, never runtime-imported. Activity views request delivery state only, never recipients or payloads: `GET /admin/postal/webhooks` takes a strict `limit` (1–100, default 25), `offset` and the optional filters `status`, `event_type` and `q` (over `message_id`) and returns `{ events, count, limit, offset }`, selecting only the six activity fields; `GET /admin/postal/notifications` lists only notifications whose `provider_id` is the registered `postal` provider, takes a strict `limit` (1–100, default 20), `offset`, `status` and `q` (over `template`/`external_id`), selects only `id`, `channel`, `template`, `status`, `external_id`, `provider_id`, `created_at`, and returns `{ notifications, count, limit, offset }`; both order by `created_at` DESC and reject `fields`/`order`; a single message is inspected on demand through `/admin/postal/messages/:id`
26. Every admin string goes through `t()` (or `<Trans>` for sentences with markup) in the plugin's own `postal` namespace (`useTranslation("postal")`, sidebar label via `translationNs: "postal"`), with every plugin key present in both `en.json` and `de.json`; core dashboard keys (`actions.*`, `general.*`, `fields.*`) may be reused through the dashboard's `fallbackNS` instead of being duplicated. Never silence the typed `t()` with `as any` on a static key. `src/admin/i18n/i18n.test.ts` enforces key existence (plugin or core bundle), keys built from data, locale parity, placeholder and `<Trans>` tag agreement, and German umlauts
27. Admin peers that the dashboard also loads must resolve to the dashboard's own copy, or the pages crash (`No QueryClient set`, `Cannot destructure property 'basename'`, `useRouteModal` outside its context, `Form` fields without a form context) or show raw translation keys: `@medusajs/dashboard` and `react-hook-form`/`@hookform/resolvers` (exact pins of the dashboard's versions), `@tanstack/react-query`, `react-router-dom`, `i18next` and `react-i18next` (ranges that include the dashboard's pins). The devDependencies mirror the dashboard's versions where they can. pnpm consumers must hoist `@medusajs/*` and pin the shared libraries directly (README, "Admin extension and package managers"); re-check on every Medusa bump. Translations reach the dashboard only through `src/admin/i18n/index.ts`; never register bundles at run time through an `i18next` import, which breaks when that import is a second copy

## Publish and CI Rules

1. Versioning and releases are automated with **semantic-release** on the default branch, per GitLab's documented example (`docs.gitlab.com/ci/examples/semantic-release/`). Commits MUST follow Conventional Commits (`fix:` → patch, `feat:` → minor, `feat!:`/`BREAKING CHANGE:` → major) — the commit type drives the version bump; never hand-edit `package.json` version.
2. The `release:semantic` job (stage `deploy`, default branch only) runs `pnpm exec semantic-release`, which computes the next version, publishes to the GitLab npm registry (authenticated with the ephemeral `CI_JOB_TOKEN` via a generated `.npmrc`), creates a GitLab Release with generated notes, and commits the bumped `package.json` + `v*` tag back to the default branch.
3. semantic-release requires a masked project CI/CD variable `GITLAB_TOKEN` (scopes `api` + `write_repository`) allowed to push to the protected default branch and create protected `v*` tags. The npm publish uses `CI_JOB_TOKEN`, not a static npm token. The GitLab package registry does not support provenance, so the release job sets `NPM_CONFIG_PROVENANCE=false`.
4. The semantic-release plugin chain and options live in `.releaserc.json`; keep it aligned with the plugins declared in `devDependencies`.
5. Keep release validation in the repo: `release:verify` (`pnpm release:check`) must pass before `release:semantic` runs (`needs`).
6. Onboarding/reconciliation: semantic-release derives the last release from git tags, so every published version must have a matching `v<version>` tag reachable from the default branch (e.g. the `v0.1.17` baseline tag added when adopting semantic-release).
7. GitHub npm publishing (public npmjs) uses OIDC Trusted Publishing and must verify protected refs and tag/version alignment before publishing. The `npm-publish.yml` job targets the `npm-production` environment, which requires a manual reviewer approval; **an unapproved deployment expires after 30 days and the run is recorded as failed — no package is published.** Approve or reject each publish run deliberately; never leave it pending.
8. Automatic project push mirroring must remain disabled. GitHub sync is only the default-branch manual pipeline job after build and release validation, matching the current canonical GitLab SHA, using the existing masked, protected `GITHUB_MIRROR_TOKEN` through Git's askpass helper (never in argv, remote URLs, or logs), with non-force atomic pushes. Never trigger it without the user's instruction; no tag pipelines perform mirroring.

9. Security scanning uses the native `Jobs/SAST.gitlab-ci.yml` and `Jobs/Secret-Detection.gitlab-ci.yml` templates and runs on merge-request and default-branch pipelines (`AST_ENABLE_MR_PIPELINES: "true"`). The security findings **merge-request widget is Premium/Ultimate-only** and this instance is Community Edition (Free), so the `security:report` job surfaces findings in the job log and exposes the raw reports as a downloadable MR artifact (`artifacts:expose_as`) — tokenless and Free-tier-safe. `SECURITY_FAIL_ON_FINDINGS=true` turns it into a gate.

10. pnpm's supply-chain verification (`minimumReleaseAge`, default 1440 minutes since v11) must stay enabled in **every** CI job, including the npm publish job — that job holds the OIDC trusted-publishing token and must never trust the lockfile on faith. Do **not** reach for `--trust-lockfile` to work around registry throttling. The one known throttling source is `@medusajs/*`, whose packuments carry thousands of preview/snapshot versions so npmjs rate-limits requests for them (`medusajs/medusa#16294`); that is handled by the narrow `minimumReleaseAgeExclude` entry in `pnpm-workspace.yaml`, which exempts only that scope while all other dependencies keep the quarantine. GitLab additionally caches pnpm's `cache-dir` (`PNPM_CACHE_DIR`, keyed on `pnpm-lock.yaml`) so the verification result is reused across jobs. Keep the pnpm version in `.gitlab-ci.yml` (`PNPM_VERSION`) and in `npm-publish.yml` (`corepack prepare`) in sync with the `packageManager` field in `package.json`. Never add npm auth to raise a rate limit — invariant: no npm tokens in this repo.
11. GitLab jobs inherit the `uhlhosting-talos-k8s` tag so they can run on the available group runner when the untagged instance runner is paused. Keep security jobs and release gates on a runnable tagged runner.

## Validation Checklist
1. `pnpm release:check` passes (includes admin typecheck via `typecheck:admin`)
2. `npm pack --dry-run` includes the compiled `.medusa/server` bundle and the emitted `.d.ts` type targets
3. GitHub Actions publish workflow runs without npm tokens
4. GitLab CI validates, builds, and mirrors to GitHub on the allowed pipeline sources

## Maintenance Rule
- Update this file in the same commit whenever you change plugin architecture, auth behavior, route contracts, publish behavior, or CI/CD mirror behavior

## Release assets
- Use GitLab release assets as generic packages for distributable artifacts
- Keep release assets aligned with the published package version and tag
- Prefer Free-tier-safe release automation: avoid Ultimate-only security or release features unless explicitly requested

## Secrets — never let a value reach the transcript

Anything printed is permanent. It lands in the agent transcript, the shell history and
any CI log at the same instant, and there is no unprinting it. **Treat an accidental
print as a live incident requiring rotation, not a typo.** It has happened twice on this
platform: a Proxmox CSI token (2026-07-08, `base64 -d` to stdout) and GitLab's incoming
email password (2026-07-16, a `grep` over a config that matched the value along with the
key). The second one happened *despite* the rule being written down — because it was
written somewhere the agent never read, and only covered writing secrets, not reading a
file that contains one.

**Redact in the same command that reads — never afterwards.** Output is captured the
moment it is emitted. When grepping anything that could hold a credential:

```bash
grep -nE "API_KEY|TOKEN|SECRET|PASSWORD" .env | sed -E "s/=.*/= <redacted>/"
```

Rules:

- **Never print a `.env`, and never `cat` one.** List keys, not values:
  `grep -oE '^[A-Z_]+' .env`
- **Inject, never read.** `infisical run --env <env> -- <cmd>` passes values to the child
  process without them crossing your terminal. Secrets for this platform live in
  Infisical (`cerberus.uhl.cloud`), not in the repo — see `SECURITY.md` in the Talos repo
  for the project layout and rotation procedure.
- **`infisical secrets set ... >/dev/null`** — it echoes the value back in a confirmation
  table. The redirect is not optional.
- **Never `kubectl get secret -o yaml`, never `| base64 -d`.** Keys only:
  `kubectl -n <ns> get secret <name> -o jsonpath='{.data}' | jq 'keys'`
- **Never print a GitLab CI variable's value** (`glab variable get`, masked or not), and
  never echo one inside a job — a masked variable is masked in job logs, not in yours.
- **Pass secrets on stdin, never argv** — `argv` shows up in `ps` and shell history.
- **Never ask a human to paste a secret into chat.** Their paste is transcript too. Hand
  them a command that reads from stdin instead.

If a value does escape: say so immediately, name exactly what leaked, and rotate it. A
quiet fix leaves a live credential in a transcript nobody knows to purge.

## Unified commit and release policy

- Use Conventional Commits: `type(scope): description`. The scope is optional,
  lowercase, and may contain letters, numbers, dots, slashes, underscores, or
  hyphens.
- `fix` and `perf` release a patch, `feat` releases a minor, and a `!` or
  `BREAKING CHANGE:` footer releases a major.
- `chore(deps)` releases a patch. This is the workspace-wide pattern for
  dependency updates that must reach the published package.
- Other `build`, `chore`, `ci`, `docs`, `refactor`, `style`, and
  `test` commits do not release.
- Do not use `fix` or `feat` only to force a release. The subject must describe
  the actual change.
- Run `pnpm commitlint` before pushing. It validates the local commit range;
  the release gate validates the current pipeline commit from GitLab CI.

## CI release contract

- `security:secrets` requires the secret-detection artifact and fails closed for missing, malformed, unsuccessful or nonempty reports. Logs contain status/count metadata only. The fixed input is `gl-secret-detection-report.json`.
- Semantic release and the existing manual GitHub mirror explicitly require validation, tests, native integration, SAST, the secret gate, security summary, build and release verification. Automatic GitHub mirroring remains disabled.
- Both installed semantic-release analyzer and notes generator share parser options recognizing `!` headers and breaking-change footers. Regression tests preserve the documented release rules; ordinary CI/chore changes do not publish.
- Suppress only duplicate branch push pipelines with an open MR; retain existing MR, tag and default-branch workflow behavior.
