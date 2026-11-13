# @uhlhosting/medusa-notification-postal

[![coverage](https://gitlab.uhlhost.net/uhlhosting/medusa-notification-postal/badges/main/coverage.svg?job=test)](https://gitlab.uhlhost.net/uhlhosting/medusa-notification-postal/-/jobs?scope=all&ref_type=branches&ref=main)

A production-ready Postal notification provider for Medusa. Designed for reliable transactional email delivery through Postal's HTTP API, strong configuration validation, template-based workflows, and seamless integration with Medusa’s notification system.

## Release

- Current package version: [![npm version](https://img.shields.io/npm/v/@uhlhosting/medusa-notification-postal.svg)](https://www.npmjs.com/package/@uhlhosting/medusa-notification-postal)
- License: `MIT`
- Changelog: [`CHANGELOG.md`](./CHANGELOG.md)

## Options

The package has two sets of options: the **provider** options, under the Notification Module, and the **plugin** options, on the `plugins` entry. See [Usage](#usage) for where each goes.

### Provider options

- `auth_type` - Postal API mode
- `from` - default sender e-mail address
- `base_url` - Postal base URL, for example `https://postal.example.com`
- `api_key` - Postal server API key used in `X-Server-API-Key`
- `request_timeout_ms` - outbound Postal HTTP timeout in ms. Optional. It takes precedence over `POSTAL_REQUEST_TIMEOUT_MS`, falls back to that variable and then to `10000`, and is clamped to 1000-60000.

`auth_type` only accepts `smtp-api` (the Postal HTTP API); any other value is rejected at startup.

### Plugin options

Every plugin option is off unless you set it, so upgrading changes nothing for a store that does not configure them.

| Option | Default | Effect |
| --- | --- | --- |
| `notification_retention_days` | unset (off) | A daily job (`postal-purge-expired-notifications`, 03:30) hard-deletes **every** row in Medusa's core `notification` table created more than this many days ago, whatever its provider, channel, template, resource or status. |
| `webhook_event_retention_days` | unset (off) | A daily job (`postal-purge-webhook-events`, 03:40) hard-deletes redacted `postal_webhook_events` delivery metadata created more than this many days ago. Recipient addresses and raw Postal payloads are never retained. |
| `ignore_engagement_webhooks` | `false` | `MessageLinkClicked` and `MessageLoaded` callbacks are acknowledged but neither stored nor emitted as `postal.clicked` / `postal.loaded`. Delivery outcomes (sent, delayed, failed, held, bounced, DNS errors) are still recorded. |

The retention options take a whole number of days from 1 to 7300, as a number or a numeric string. Any other value leaves that purge off, and the job logs a warning that names the option but not the value. Job schedules are fixed in the job files; the periods are read from the plugin module at run time. The jobs log counts and cutoffs only, never recipients or content.

Webhook purge additionally requires a published receipt with no publication owner or lease expiry. Unpublished work and any lease metadata survive regardless of age, including expired or inconsistent leases, so retention cannot discard recoverable delivery work. Investigate unresolved receipts rather than deleting them to force progress. Published, unleased metadata retains the configured creation-time cutoff; notification retention is unchanged. Approve the replay horizon before enabling callback retention.

`notification_retention_days` is deliberately provider-neutral. The `notification` table is shared by every notification provider in the store, and each row is delivery metadata (recipient, template, provider message id, sometimes a Reply-To address) with no retention of its own. Before you set it, check that nothing in your store relies on old rows: a notification `idempotency_key` only deduplicates while its row exists.

### Environment variables

The provider options above are typically wired from environment variables. The plugin also reads the following at runtime:

| Variable | Secret | Purpose |
| --- | --- | --- |
| `POSTAL_AUTH_TYPE` | no | Auth mode; only `smtp-api` is supported (default `smtp-api`). |
| `POSTAL_FROM` | no | Default sender address (`from` option): one plain address such as `shop@example.com`, without a display name (use `provider_data.from_name` for that). |
| `POSTAL_BASE_URL` | no | Postal base URL (`base_url` option). Must be `http`/`https`. Internal self-hosted DNS names are supported; `localhost` and literal private, loopback or link-local IP addresses are rejected before a request. Credentials/query/fragment and redirects are forbidden; restrict configuration access and egress. |
| `POSTAL_API_KEY` | **yes** | Postal server API key (`api_key` option). |
| `POSTAL_WEBHOOK_TOKEN` | **yes** | Shared secret in the tokenized webhook path. Required for webhooks and not generated: until it is set the webhook route rejects every call and the admin shows no callback URL. |
| `POSTAL_WEBHOOK_PUBLIC_KEY` | no | Postal's RSA public key (PEM, JWK, or the single-key JWKS from `/.well-known/jwks.json`). When set, webhooks must also carry a valid Postal signature. |
| `POSTAL_REQUEST_TIMEOUT_MS` | no | Outbound Postal HTTP timeout in ms (default `10000`, clamped to 1000-60000). The `request_timeout_ms` provider option wins when set. The deadline includes body consumption and responses are capped at 1 MiB. |
| `POSTAL_TEST_TO` | no | Recipient for admin test sends, and the address sandbox mode redirects to when no test recipient is saved in the admin. |
| `POSTAL_SANDBOX` | no | `true` redirects every recipient to `POSTAL_TEST_TO` (see [Sandbox mode](#sandbox-mode)). Off unless set. |
| `MEDUSA_BACKEND_URL` | no | Origin for the absolute webhook callback URL shown in the admin (`VITE_BACKEND_URL` is the fallback). Request `Origin`/`Host`/`X-Forwarded-*` headers are never used for it. |

No other variables are read. The template registry, the webhook tag prefix (`uhlhosting.medusa-notification-postal:`), the webhook events table (`postal_webhook_events`), the provider identifier (`notification-postal`) and the module name (`postalPlugin`) are fixed in code and cannot be overridden from the environment.

Keep the secret variables out of logs and client-visible surfaces; the admin settings endpoint never returns them.

### Sandbox mode

A staging or preview deployment sends the same mail a production one does — order confirmations, quotes, contact enquiries — to the same real customers. Set `POSTAL_SANDBOX=true` there and every recipient is replaced by the test recipient instead: the one saved in the admin settings when the process started, otherwise `POSTAL_TEST_TO`.

- `to`, `cc` and `bcc` all collapse to the single sandbox address, so nobody else is written to.
- The original addresses are preserved in `X-Postal-Sandbox-To`, `-Cc` and `-Bcc`, alongside `X-Postal-Sandbox: true`. These are applied after the caller's own headers, so a notification cannot forge or overwrite them.
- The subject is prefixed with the address it was meant for — `[sandbox: customer@example.com +3] Ihre Bestellung` — because one inbox now receives mail addressed to many different people, and the subject is the only part of that a mailbox list shows.

The switch is explicit and off by default, for two reasons:

- **`NODE_ENV` cannot stand in for it.** A typical Medusa container image sets `NODE_ENV=production` in its runtime stage, so staging, preview and production are all "production" to the running process and the value carries no signal.
- **Neither can the presence of `POSTAL_TEST_TO`.** Production sets that too — it is the recipient of the admin's *send test email* button — so defaulting to on would turn one forgotten variable in production into every customer's order confirmation landing in an internal test inbox. Silently swallowing real mail is a worse failure than the one sandbox mode prevents, so it fails closed.

If sandbox mode is on but no test recipient is configured, the provider logs the misconfiguration once and sends as addressed; refusing would leave the environment unable to send anything at all. A test recipient that is set but is not one plain address (a list, a display name) fails every send instead, because the operator asked for a sandbox and mail must not fall through to real people. Sandbox log lines carry recipient counts only, never addresses.

### Settings persistence

Non-secret settings edited in the admin (`from`, `base_url`, `test_to`) persist in the `postal_setting` table via the plugin module — run `medusa db:migrate` after installing. Secrets (`POSTAL_API_KEY`, `POSTAL_WEBHOOK_TOKEN`) are sourced from the environment/provider options only, are read-only in the admin UI, and are never written to disk. Changes that affect the constructed provider take effect after a backend restart. Configure Notification `dependencies: ["postalPlugin"]` as below. The module captures an immutable boot snapshot and the provider applies the saved sender and test recipient only when the saved destination exactly matches the operator-approved provider URL. Changing destinations requires updating host configuration and restarting; a mismatch blocks the provider before any request and retains the pending flag. Every save is a new settings revision. Once constructed with the snapshot, the provider acknowledges that exact revision in the background, so the restart notice clears without waiting for mail and a failed acknowledgment never fails a send. Medusa builds providers on first use, so the admin settings read resolves the provider and waits for this acknowledgment, and the first page load after a restart already shows the cleared notice; edits saved after the process started remain pending until another restart. The plugin never writes the environment into the settings row and never changes environment variables, so a field with no saved value always follows its variable. Without `dependencies: ["postalPlugin"]` the provider runs on its options and the environment alone and has no persisted settings contract. Clearing a field in the admin removes its saved override, so after the restart the value comes from the matching environment variable again; until then the admin shows a restart notice.

## Usage

Register the plugin package so its module, migrations, routes, and Admin
extension are loaded. Then register the explicit Postal provider subpath under
the Notification Module:

```ts
module.exports = defineConfig({
  plugins: [
    {
      resolve: "@uhlhosting/medusa-notification-postal",
      // Plugin options; all optional and off by default.
      options: {
        notification_retention_days: 90,
        webhook_event_retention_days: 90,
        ignore_engagement_webhooks: true,
      },
    },
  ],
  modules: [
    {
      resolve: "@medusajs/medusa/notification",
      dependencies: ["postalPlugin"],
      options: {
        providers: [
          {
            resolve:
              "@uhlhosting/medusa-notification-postal/providers/postal",
            id: "postal",
            options: {
              channels: ["email"],
              auth_type: "smtp-api",
              from: process.env.POSTAL_FROM,
              base_url: process.env.POSTAL_BASE_URL,
              api_key: process.env.POSTAL_API_KEY,
              request_timeout_ms: 10000,
            },
          },
        ],
      },
    },
  ],
})
```

### Admin pages

The plugin adds one entry under **Settings → Extensions → Postal**, built from
the dashboard's own layouts and components:

| Path | What it shows |
| --- | --- |
| `/settings/postal` | Sender, Postal server URL, default test recipient, transport, provider status and secret status (configured or missing, never a value), the built-in templates and the webhook callback path. Widget zones `postal.settings` and `postal.settings.side`. |
| `/settings/postal/edit` | Drawer to edit the non-secret settings. Only changed fields are saved; an emptied field falls back to its environment variable after the restart. |
| `/settings/postal/send-test` | Sends a test e-mail through `sendPostalTestWorkflow`. `/settings/postal/send-test/<name>` preselects a template. Without a recipient the test goes to the default test recipient, else to the sender. |
| `/settings/postal/templates/:name` | Template preview: rendered HTML, source and example payload. |
| `/settings/postal/activity` | Sent e-mails and recorded delivery events (paginated, searchable and filterable by status; the state lives in the URL), plus the tokenized webhook URL to paste into Postal. Widget zone `postal.activity`. |
| `/settings/postal/activity/messages/:id` | Live details and delivery attempts of one Postal message. |
| `/settings/postal/activity/send-test` | The send-test form opened from the Activity page; it closes back to Activity with its table state. |

The widget zones are declared for `defineWidgetConfig` in the package types.

### Admin extension and package managers

The Postal admin pages run inside the Medusa dashboard and use its public
extension API (`@medusajs/dashboard/components`, `/hooks` and `/lib`). They
share the dashboard's copies of `@medusajs/dashboard`, `react-hook-form`,
`@hookform/resolvers`, `@tanstack/react-query`, `react-router-dom`, `i18next`
and `react-i18next`. The plugin declares them as peer dependencies and each
must resolve to the **same installed copy** the dashboard uses.

- **npm / yarn**: nothing to do; the dashboard's copies are hoisted and satisfy
  the peer ranges.
- **pnpm**: two project-level settings are needed, otherwise the admin fails to
  start or the Postal pages crash (`No QueryClient set, use QueryClientProvider
  to set one`, `useRouteModal must be used within a RouteModalProvider`, or form
  fields without a form context).

  1. Hoist the dashboard's packages (pnpm 10+ reads this from
     `pnpm-workspace.yaml`; the `public-hoist-pattern` lines in a starter's
     `.npmrc` are no longer honoured). `*@medusajs/*` covers
     `@medusajs/dashboard`:

     ```yaml
     publicHoistPattern:
       - "*@medusajs/*"
       - "@tanstack/react-query"
       - "@hookform/resolvers"
       - react-hook-form
       - react-i18next
       - react-router-dom
     ```

  2. Pin the shared packages to the versions the dashboard ships. pnpm installs
     a plugin's peer dependencies at the newest version in range, which is not
     necessarily the dashboard's, so without direct pins the plugin can get its
     own copy: `react-router-dom` breaks navigation (`Cannot destructure
     property 'basename'`), `@tanstack/react-query` breaks every page,
     `react-hook-form` breaks the edit and test forms, and
     `i18next`/`react-i18next` leave labels showing raw translation keys. Print
     the dashboard's versions, then add them as direct dependencies:

     ```bash
     node -e "const m=require.resolve('@medusajs/medusa/package.json');const d=require(require.resolve('@medusajs/dashboard/package.json',{paths:[m]}));console.log(['@tanstack/react-query','react-router-dom','i18next','react-i18next','react-hook-form','@hookform/resolvers'].map(n=>n+'@'+d.dependencies[n]).join(' '))"
     pnpm add @tanstack/react-query@<v> react-router-dom@<v> i18next@<v> react-i18next@<v> react-hook-form@<v> @hookform/resolvers@<v>
     ```

     `pnpm why @medusajs/dashboard` and `pnpm list react-hook-form
     react-router-dom` should then each show a single version. Repeat after
     every Medusa upgrade.

## Workflow tracking

Use Medusa notification workflows and pass workflow metadata in `provider_data`:

```ts
await notificationModuleService.createNotifications({
  channel: "email",
  to: "cosmin@example.com",
  template: "order-placed",
  content: {
    subject: "Order confirmation",
    html: "<p>Thanks for your order</p>",
    text: "Thanks for your order",
  },
  provider_data: {
    workflow_event: "order.placed",
    workflow_run_id: "wf_run_123",
  },
})
```

The provider logs `workflow_event` and `workflow_run_id` for traceability in Medusa runtime logs.

## Postal Webhooks

The plugin now exposes a public ingestion endpoint for Postal delivery lifecycle webhooks:

```text
POST /postal/webhooks/<postal-webhook-token>
```

The exact tokenized URL (with a copy button) is shown on the Postal admin activity page once `POSTAL_WEBHOOK_TOKEN` is set. The absolute callback URL is built only from a configured backend origin (`MEDUSA_BACKEND_URL`, then `VITE_BACKEND_URL`) — request headers are never trusted for it, and when no origin is configured only the callback path is shown. The settings screen intentionally only shows the callback path so the secret stays out of the configuration surface.

It accepts the Postal message status events documented by Postal:

- `MessageSent`
- `MessageDelayed`
- `MessageDeliveryFailed`
- `MessageHeld`
- `MessageBounced`
- `MessageLinkClicked`
- `MessageLoaded`
- `DomainDNSError`

Postal delivers each webhook as an envelope, `{ "event", "timestamp", "payload", "uuid" }`, with the documented message data under `payload`. The route reads that envelope (a flat body is also accepted). Message delivery events are recorded only when the message carries this plugin's tag (`uhlhosting.medusa-notification-postal:<template>`, added to every send), so mail sent by other applications on the same Postal server is ignored. `DomainDNSError` has no message tag and is recorded as a server-wide event. Recording is idempotent per callback: a replayed callback is acknowledged without a second row. Only allowlisted metadata enters workflow state; recipients and raw callbacks do not.

Only normalized delivery metadata is stored (event type, status, provider message ID and timestamps), never the raw callback, so you can follow delivery state changes on the admin activity page (Settings → Postal → Activity) after Postal calls back into Medusa.

The activity page shows a redacted webhook activity log and the endpoint to configure inside Postal. It exposes event type, status, provider message ID, and timestamps only - never recipients or raw callbacks.

Postal's HTTP payload docs are separate from webhook delivery callbacks and are mainly useful if you are also handling inbound mail by HTTP. Postal's auto-responder, bounce, wildcard, and address-tag docs are relevant when you want to route inbound mail or reason about delivery replies, but they do not change the webhook callback contract itself.

### Signature verification (optional)

The URL token is always required. To also verify that each webhook really came from your Postal installation, set `POSTAL_WEBHOOK_PUBLIC_KEY` to Postal's public signing key. Fetch it without authentication from `https://<postal-host>/.well-known/jwks.json` and paste the JSON as-is, or paste the key as PEM. On the Postal host, `postal default-dkim-record` also prints it: wrap the `p=` value in `-----BEGIN PUBLIC KEY-----` / `-----END PUBLIC KEY-----` lines. PEM with literal `\n` escapes (single-line env files) is accepted.

When the key is set, the plugin verifies the signature over the exact raw request body:

- `X-Postal-Signature-256` (RSA SHA256, Postal ≥ 3.2) is checked whenever present. A failed SHA256 check is never retried with SHA1.
- `X-Postal-Signature` (RSA SHA1, legacy Postal 2.x) is used only when the SHA256 header is absent.
- Requests with a missing or invalid signature are rejected with `401`, as are requests with a wrong token. An unparseable key fails closed: every token-authenticated webhook gets a `500` and the backend log says why.

Leave the variable unset to rely on the URL token alone.

### Template registry and metadata passthrough

Every notification must supply its own content: a `subject` plus an `html` or `text` body, in the core `content` field or in `provider_data`. A missing text part is derived from the HTML, and text-only content is wrapped in minimal, unbranded HTML. A notification without that content is rejected; the provider never substitutes example content, so a template name alone never mails a placeholder to a customer. Transport fields (`from`, `cc`, `bcc`, `headers`, …) are read from `provider_data` only. The notification's `data` holds template variables that Medusa stores and shows to Admin users, so it never steers the sender, recipients or headers.

The template name is a label: it becomes the Postal tag (`uhlhosting.medusa-notification-postal:<template>`) that attributes delivery callbacks. The plugin ships example content for common notification flows, used by the admin preview and test-send panel:

| Template | Purpose | Typical Medusa event | Notes |
| --- | --- | --- | --- |
| `default` | Untemplated notifications | Any notification without a template name | The tag used when no template name is given; content always comes from the caller. |
| `postal-test` | Provider transport validation | `postal.example.test` | Used for operator sends and transport checks. |
| `postal-admin-test` | Admin settings validation | `admin.postal.test` | Used by the admin test-send form. |
| `order-placed` | Customer order confirmation | `order.placed` | Shared transactional order mail. |
| `admin-invite` | Native Medusa Admin invitation | `invite.created`, `invite.resent` | Use application-rendered content so the environment-specific invite URL is delivered without logging the token. |
| `password-reset` | Account password reset | `customer.password_reset` | Shared auth email template. |
| `email-verification` | Account email verification | `customer.email_verification` | Shared auth email template. |
| `welcome` | Customer onboarding | `customer.welcome` | Shared onboarding and first-contact template. |
| `abandoned-cart` | Cart recovery | `cart.abandoned` | Shared recovery reminder template. |
| `restock-available` | Back-in-stock alert | `restock.available` | Shared inventory alert template. |

Any other template name works the same way: it is used as the tag, with the content you pass. You can also pass extra tracing data through `provider_data.metadata` and `provider_data.custom_args`:

```ts
provider_data: {
  subject: "Order confirmation",
  html: "<p>Thanks for your order</p>",
  text: "Thanks for your order",
  workflow_event: "order.placed",
  workflow_run_id: "wf_run_123",
  metadata: {
    store: "main",
    environment: "production",
  },
  custom_args: {
    order_id: "ord_123",
    customer_group: "vip",
  },
}
```

`custom_args` are normalized into safe email headers for transport-level traceability. `metadata` stays available in Medusa-side notification data and logs.

The admin Postal settings page uses these examples for test-send template selection; a test send always carries a complete message: the selected example when you leave the body empty, otherwise exactly your HTML and/or text (never mixed with the example). The sender is always the configured one.
The selected template also shows a preview of its subject, text, and HTML in the admin test-send panel.
That panel also includes a full example payload with recipient, sender identity, workflow metadata, and sample custom args for the selected template.
The same panel now lets you load the example values into the test form with one click, edit the message subject/text/HTML/custom args/metadata, or copy the example JSON directly.
It also exposes `cc`, `bcc`, and custom `headers` so test sends match the provider contract more closely.

You can also set sender identity fields when you need branded mail or a separate reply path:

```ts
provider_data: {
  from: "no-reply@example.com",
  from_name: "Postal Admin",
  reply_to: "support@example.com",
  cc: "billing@example.com",
  bcc: ["archive@example.com"],
  headers: {
    "X-Trace-Id": "trace_123",
  },
}
```

`from_name` formats the sender as `Name <email>`. `reply_to` is forwarded to Postal as both the `reply_to` field and the `Reply-To` header when it is exactly one bare printable-ASCII address (surrounding whitespace is trimmed). Anything else (a display name, a list, CR/LF, non-ASCII or invisible characters) is dropped and a warning is logged that names no address; the message is still sent, without a reply path. A `Reply-To` entry in `provider_data.headers` (in any letter case) gets the same check and is dropped the same way when it is not one plain address. When `reply_to` is valid it replaces any such header, and at most one `Reply-To` is sent. This makes it safe to pass a customer-supplied address, such as a contact-form enquirer's, either way.

### Programmatic Workflows

`sendPostalEmailWorkflow` sends one e-mail per recipient through Medusa's Notification module and the Postal provider.

```typescript
import { sendPostalEmailWorkflow } from "@uhlhosting/medusa-notification-postal"

const { result } = await sendPostalEmailWorkflow(req.scope).run({
  input: {
    to: "cosmin@example.com",
    from: "custom-sender@example.com", // Optional, defaults to the configured sender
    template: "order-placed",          // Optional, the Postal tag; defaults to "default"
    resource_type: "order",            // Optional, stored on the notification row
    resource_id: "order_123",          // Optional, stored on the notification row
    provider_data: {
      subject: "Your order",
      html: "<p>Thanks for your order.</p>",
      text: "Thanks for your order.",
      cc: "billing@example.com",
      workflow_event: "order.placed",  // Stored as the notification's trigger_type
      workflow_run_id: "wf_run_123",   // Optional, keys the idempotency_key
    },
  },
})

// result:
// {
//   notifications: [{ id, to, status, external_id, created_at }],
//   deduplicated: false
// }
```

Without `workflow_run_id`, the workflow's transaction id keys the `idempotency_key`, so a replay of the same transaction does not send twice; a new run is a new send. `deduplicated` is `true` when a recipient was skipped because its key was already sent, and that recipient is then absent from `notifications`.

The exported workflows expose hooks:

| Workflow | Hook | Input | Use |
| --- | --- | --- | --- |
| `sendPostalEmailWorkflow` | `postalNotificationsBuilt` | `{ notifications }` (the `CreateNotificationDTO`s) | Runs before the send; throw to reject it |
| `sendPostalEmailWorkflow` | `postalEmailSent` | `{ notifications }` (as in the result) | Runs after the notification rows exist |
| `savePostalSettingsWorkflow` | `postalSettingsSaved` | `{ settings }` (public settings, no secrets) | Throwing rolls the settings row back |

```typescript
sendPostalEmailWorkflow.hooks.postalEmailSent(async ({ notifications }, { container }) => {
  // e.g. link the notification ids to your own records
})
```

`publishPostalWebhookWorkflow` takes `{ id }` (a recorded webhook event id) and returns `{ id, published }`.

## Admin API

Every `/admin` route requires an authenticated Medusa admin user (session, bearer token or secret API key). Secrets never appear in a response.

| Method and path | Query or body | Response |
| --- | --- | --- |
| `GET /admin/plugin-settings/postal` | | `{ settings }`: effective non-secret settings, `configured` booleans for secrets, `pending_restart` |
| `POST /admin/plugin-settings/postal` | `{ auth_type?, from?, base_url?, test_to? }` (an empty string clears a saved override) | `{ settings }` with `pending_restart: true` |
| `POST /admin/postal/send-test` | `to`, `template`, `subject`, `html`, `text`, `cc`, `bcc`, `from_name`, `reply_to`, `headers`, `custom_args`, `metadata` (all optional; body up to 5 MB) | `{ workflow_run_id, to, delivery }` |
| `GET /admin/postal/health` | | `{ health: { status: "ok", auth_type, mode } }`, or `503` `{ health: { status: "unavailable" } }` |
| `GET /admin/postal/notifications` | `limit` (1–100, default 20), `offset`, `status` (`pending`, `success`, `failure`), `q` (matches `template` or `external_id`) | `{ notifications, count, limit, offset }`, newest first |
| `GET /admin/postal/webhooks` | `limit` (1–100, default 25), `offset`, `status`, `event_type`, `q` (matches `message_id`) | `{ events, count, limit, offset }`, newest first |
| `GET /admin/postal/webhook-url` | | `{ webhook: { path, callback_url } }`; `404` without `POSTAL_WEBHOOK_TOKEN` |
| `GET /admin/postal/messages/:id` | numeric Postal message id | `{ message: { id, status, details, deliveries } }`; `400` for a non-numeric id, `404` for an unknown one |

`/admin/postal/notifications` lists only notifications sent by the `postal` provider and selects `id`, `channel`, `template`, `status`, `external_id`, `provider_id` and `created_at`: never recipients, template data or provider payloads. `/admin/postal/webhooks` selects only `id`, `event_type`, `status`, `message_id`, `occurred_at` and `created_at`. Both reject any other query parameter, including `fields` and `order`.

## Production migration

Medusa 2.22.6/UI 4.2.13 and the callback replay/publication migration are required. See [migration and deployment gates](docs/production-readiness-migration.md) before upgrading server/worker processes.

### Upgrade notes: native module, provider and job behaviour

Run `medusa db:migrate` before starting the upgraded server. It adds `postal_setting.revision` and the soft-delete indexes the data models declare, and repairs settings rows that earlier versions seeded from the environment: every stored `from`, `base_url` or `test_to` value that still equals `POSTAL_FROM`, `POSTAL_BASE_URL` or `POSTAL_TEST_TO` at migration time is cleared, so the variable governs it again. The effective configuration does not change; values saved in the admin that differ from the environment are kept.

These changes affect callers:

- **Content is required.** A notification without a subject and an `html` or `text` body is rejected (`invalid_data`) instead of being sent with the built-in example content. Callers that sent by template name alone must now pass the content.
- **`data` is not transport input.** Content and transport fields previously read from `notification.data` when `provider_data` was absent must move to `provider_data` (or `content`).
- **The `from` provider option is one plain address.** A display name in `from` fails provider validation at boot; use `provider_data.from_name`.
- **Authentication failures are `401`.** A wrong webhook token or signature, and a denied `/dashboard/postal/activity` capability, now answer `401` instead of `400`.
- **Postal accepted without an id.** When Postal accepts a message but returns no message id, the notification is recorded without an `external_id` instead of an empty one.
- **`GET /admin/postal/webhooks` is paginated.** It accepts `limit` (1–100, default 25), `offset`, and the optional filters `status`, `event_type` and `q` (matches `message_id`), rejects other parameters, and returns `{ events, count, limit, offset }`. A missing module or a database error is an error response, not an empty list.
- **Delivery event ids** for new callbacks are generated by Medusa (`pstlwh_…`); existing rows keep their ids.
- **`sendPostalEmailWorkflow` returns `{ notifications, deduplicated }`** instead of `{ success, delivery, deliveries }`, and stores `workflow_event` in the notification's `trigger_type`. A send without `workflow_run_id` is now keyed by the workflow transaction id.
- **`publishPostalWebhookWorkflow` takes `{ id }`** instead of a bare id string, and returns `{ id, published }`.
- **`POST /admin/postal/send-test` is stricter.** `template` must be a registered template name and `from` is rejected (a test always uses the configured sender); both answer `400`. A custom `html` or `text` body is sent as given, without the example's other part. `workflow_run_id` is now `postaltest_<ulid>` and equals the workflow transaction id. The response is `{ workflow_run_id, to, delivery: { id, to, subject, delivered_at } }` (no constant `success` field), where `delivered_at` is the notification's creation time and `id`/`delivered_at` are `null` when the send was deduplicated.
- **Admin routes return resource envelopes.** `GET`/`POST /admin/plugin-settings/postal` return `{ settings: { ...public settings, pending_restart } }` (the `diagnostics`, `ok`, `action`, `code`, `type`, `status`, `requires_restart`, `ready_for_test` and `validation_error` fields are gone), and `POST` takes the settings fields as the body (`{ from, base_url, test_to, auth_type }`) instead of `{ action: "save", settings }`. `GET /admin/postal/health` returns `{ health: { status: "ok", auth_type, mode } }`, or `503` with `{ health: { status: "unavailable" } }`. `GET /admin/postal/messages/:id` returns `{ message: { id, status, details, deliveries } }` (only the delivery state: message bodies, headers, attachments and the raw message are no longer requested from Postal or returned); an unknown message is `404`.
- **`GET /admin/postal/webhook-url` no longer returns the bare token.** It returns `{ webhook: { path, callback_url } }`, where `callback_url` is `null` without a configured backend origin, and answers `404` when `POSTAL_WEBHOOK_TOKEN` is unset.
- **The webhook acknowledgement changed.** `POST /postal/webhooks/:token` answers `202` with `{ event: { id, event_type, status } }`, or `{ ignored: true }` for callbacks that are not recorded. A present but mistyped envelope key (`event`, `uuid`, `timestamp`, `payload`) is rejected with `400`.
- **New `GET /admin/postal/notifications`.** See [Admin API](#admin-api).
- **The admin pages moved to Settings.** The top-level **Postal** sidebar entry (`/postal`) and the legacy `/plugin-settings/postal` redirect are gone; there are no redirects, so update bookmarks. Settings are at `/settings/postal`, activity at `/settings/postal/activity` (see [Admin pages](#admin-pages)). The admin translations moved into their own `postal` namespace; projects that overrode the former `postal.*` keys in the `translation` namespace must move their overrides.
- **New admin peer dependencies.** `@medusajs/dashboard` (`2.22.6`), `react-hook-form` (`7.83.0`) and `@hookform/resolvers` (`6.0.0`), the versions the dashboard ships. pnpm projects should extend their hoist pattern and pins as described in [Admin extension and package managers](#admin-extension-and-package-managers).
