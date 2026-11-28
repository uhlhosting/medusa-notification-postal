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
| `POSTAL_FROM` | no | Default sender address (`from` option). |
| `POSTAL_BASE_URL` | no | Postal base URL (`base_url` option). Must be `http`/`https`. Internal self-hosted DNS names are supported; `localhost` and literal private, loopback or link-local IP addresses are rejected before a request. Credentials/query/fragment and redirects are forbidden; restrict configuration access and egress. |
| `POSTAL_API_KEY` | **yes** | Postal server API key (`api_key` option). |
| `POSTAL_WEBHOOK_TOKEN` | **yes** | Shared secret in the tokenized webhook path. Required for webhooks and not generated: until it is set the webhook route rejects every call and the admin shows no callback URL. |
| `POSTAL_WEBHOOK_PUBLIC_KEY` | no | Postal's RSA public key (PEM, JWK, or the single-key JWKS from `/.well-known/jwks.json`). When set, webhooks must also carry a valid Postal signature. |
| `POSTAL_REQUEST_TIMEOUT_MS` | no | Outbound Postal HTTP timeout in ms (default `10000`, clamped to 1000-60000). The `request_timeout_ms` provider option wins when set. The deadline includes body consumption and responses are capped at 1 MiB. |
| `POSTAL_TEST_TO` | no | Recipient for admin test sends, and the address sandbox mode redirects to. A test recipient saved in the admin settings wins over it (from the next restart). |
| `POSTAL_SANDBOX` | no | `true` redirects every recipient to the test recipient (see [Sandbox mode](#sandbox-mode)). Off unless set. |
| `MEDUSA_BACKEND_URL` | no | Origin for the absolute webhook callback URL shown in the admin (`VITE_BACKEND_URL` is the fallback). Request `Origin`/`Host`/`X-Forwarded-*` headers are never used for it. |

Apart from the dedicated `DASHBOARD_POSTAL_ACTIVITY_*` variables of the capability-only `GET /dashboard/postal/activity` route (see [docs/dashboard-postal-activity.md](docs/dashboard-postal-activity.md)), no other variables are read. The template registry, the webhook tag prefix (`uhlhosting.medusa-notification-postal:`), the webhook events table (`postal_webhook_events`), the provider identifier (`notification-postal`) and the module name (`postalPlugin`) are fixed in code and cannot be overridden from the environment.

Register the provider with `id: "postal"` as in the configuration example below. The admin health (`GET /admin/postal/health`) and message-inspection (`GET /admin/postal/messages/:id`) routes resolve it by that id through the Notification module's provider registry; `notification-postal` is only the provider class identifier.

Keep the secret variables out of logs and client-visible surfaces; the admin settings endpoint never returns them.

### Sandbox mode

A staging or preview deployment sends the same mail a production one does — order confirmations, quotes, contact enquiries — to the same real customers. Set `POSTAL_SANDBOX=true` there and every recipient is replaced by the test recipient instead: the one saved in the admin settings (taken from the boot snapshot, so a change applies after a restart), else `POSTAL_TEST_TO`. It must be one bare address; the display-name form (`QA <qa@example.com>`) is rejected.

- `to`, `cc` and `bcc` all collapse to the single sandbox address, so nobody else is written to.
- The original addresses are preserved in `X-Postal-Sandbox-To`, `-Cc` and `-Bcc`, alongside `X-Postal-Sandbox: true`. These are applied after the caller's own headers, so a notification cannot forge or overwrite them.
- The subject is prefixed with the address it was meant for — `[sandbox: customer@example.com +3] Ihre Bestellung` — because one inbox now receives mail addressed to many different people, and the subject is the only part of that a mailbox list shows.

The switch is explicit and off by default, for two reasons:

- **`NODE_ENV` cannot stand in for it.** A typical Medusa container image sets `NODE_ENV=production` in its runtime stage, so staging, preview and production are all "production" to the running process and the value carries no signal.
- **Neither can the presence of `POSTAL_TEST_TO`.** Production sets that too — it is the recipient of the admin's *send test email* button — so defaulting to on would turn one forgotten variable in production into every customer's order confirmation landing in an internal test inbox. Silently swallowing real mail is a worse failure than the one sandbox mode prevents, so it fails closed.

If sandbox mode is on but no single bare test recipient is configured, every send fails before it reaches Postal with `Postal sandbox requires one plain ASCII test recipient`. Sandbox mode fails closed: an environment that asked for it never writes to real recipients.

### Settings persistence

Non-secret settings edited in the admin (`from`, `base_url`, `test_to`) persist in the `postal_setting` table via the plugin module — run `medusa db:migrate` after installing. Secrets (`POSTAL_API_KEY`, `POSTAL_WEBHOOK_TOKEN`) are sourced from the environment/provider options only, are read-only in the admin UI, and are never written to disk. Changes that affect the constructed provider take effect after a backend restart. Configure Notification `dependencies: ["postalPlugin"]` as below. The module captures an immutable boot snapshot and applies the saved sender only when the saved destination exactly matches the operator-approved provider URL. Changing destinations requires updating host configuration and restarting; a mismatch blocks the provider before any request and retains the pending flag. The first provider send acknowledges only the exact saved revision applied, so later admin edits remain pending until another restart. No global environment variables are changed. Using the provider alone without the Postal plugin is an environment/options-only configuration and has no persisted settings contract. Clearing a field in the admin removes its saved override, so after the restart the value comes from the matching environment variable again; until then the admin shows a restart notice.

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

### Admin extension and package managers

The Postal admin pages run inside the Medusa dashboard and share its copies of
`@tanstack/react-query`, `react-router-dom`, `i18next` and `react-i18next`. The
plugin declares them as peer dependencies and each must resolve to the **same
installed copy** the dashboard uses.

- **npm / yarn**: nothing to do. The runtime peers pin the versions the
  dashboard pins (`@tanstack/react-query` 5.64.2, `react-router-dom` 7.18.2,
  `react-i18next` 13.5.0), so npm installs one shared copy instead of a newer
  one next to the dashboard's. `i18next` is only used for types.
- **pnpm**: two project-level settings are needed, otherwise the admin fails to
  start or the Postal pages crash with
  `No QueryClient set, use QueryClientProvider to set one`.

  1. Hoist the dashboard's packages (pnpm 10+ reads this from
     `pnpm-workspace.yaml`; the `public-hoist-pattern` lines in a starter's
     `.npmrc` are no longer honoured):

     ```yaml
     publicHoistPattern:
       - "*@medusajs/*"
       - "@tanstack/react-query"
       - react-i18next
       - react-router-dom
     ```

  2. Pin the four shared packages to the versions the dashboard ships. pnpm
     installs a plugin's peer dependencies at the newest version in range, which
     is not the dashboard's, so without direct pins the plugin gets its own copy
     of each: `react-router-dom` breaks the "Open activity page" link
     (`Cannot destructure property 'basename'`), `@tanstack/react-query`
     breaks every page (`No QueryClient set`), and `i18next`/`react-i18next`
     leave labels showing raw translation keys. Print the dashboard's versions,
     then add them as direct dependencies:

     ```bash
     node -e "const m=require.resolve('@medusajs/medusa/package.json');const d=require(require.resolve('@medusajs/dashboard/package.json',{paths:[m]}));console.log(['@tanstack/react-query','react-router-dom','i18next','react-i18next'].map(n=>n+'@'+d.dependencies[n]).join(' '))"
     pnpm add @tanstack/react-query@<v> react-router-dom@<v> i18next@<v> react-i18next@<v>
     ```

     `pnpm list react-router-dom` should then show a single version. Repeat
     after every Medusa upgrade.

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

Postal 3.3.7 and later refuse to send webhooks to private, loopback, link-local and other reserved addresses (RFC 1918, 100.64/10, 127/8, 169.254/16, ::1, fc00::/7, fe80::/10, ...) unless the destination host or IP/CIDR range is listed in Postal's `postal.allowed_request_destinations` (env `POSTAL_ALLOWED_REQUEST_DESTINATIONS`). If your Medusa callback URL resolves to an internal address, for example a cluster-internal service, add it there. Otherwise Postal never reaches Medusa and nothing is logged on the Medusa side.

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

Only normalized delivery metadata is stored (event type, status, provider message ID and timestamps), never the raw callback, so you can follow delivery state changes in the admin Postal page after Postal calls back into Medusa.

The admin page shows a redacted webhook activity log and the endpoint to configure inside Postal. It exposes event type, status, provider message ID, and timestamps only - never recipients or raw callbacks.

Postal's HTTP payload docs are separate from webhook delivery callbacks and are mainly useful if you are also handling inbound mail by HTTP. Postal's auto-responder, bounce, wildcard, and address-tag docs are relevant when you want to route inbound mail or reason about delivery replies, but they do not change the webhook callback contract itself.

### Signature verification (optional)

The URL token is always required. To also verify that each webhook really came from your Postal installation, set `POSTAL_WEBHOOK_PUBLIC_KEY` to Postal's public signing key. Fetch it without authentication from `https://<postal-host>/.well-known/jwks.json` and paste the JSON as-is, or paste the key as PEM. On the Postal host, `postal default-dkim-record` also prints it: wrap the `p=` value in `-----BEGIN PUBLIC KEY-----` / `-----END PUBLIC KEY-----` lines. PEM with literal `\n` escapes (single-line env files) is accepted.

When the key is set, the plugin verifies the signature over the exact raw request body:

- `X-Postal-Signature-256` (RSA SHA256, Postal ≥ 3.2) is checked whenever present. A failed SHA256 check is never retried with SHA1.
- `X-Postal-Signature` (RSA SHA1, legacy Postal 2.x) is used only when the SHA256 header is absent.
- Requests with a missing or invalid signature are rejected with `400`. An unparseable key fails closed: every token-authenticated webhook gets a `500` and the backend log says why.

Leave the variable unset to rely on the URL token alone.

### Template registry and metadata passthrough

The plugin includes a built-in template registry for common notification flows:

| Template | Purpose | Typical Medusa event | Notes |
| --- | --- | --- | --- |
| `default` | Generic fallback preview | Any custom template name | Used when no registry match exists and content is incomplete. |
| `postal-test` | Provider transport validation | `postal.example.test` | Used for operator sends and transport checks. |
| `postal-admin-test` | Admin settings validation | `admin.postal.test` | Used by the admin test-send form. |
| `order-placed` | Customer order confirmation | `order.placed` | Shared transactional order mail. |
| `admin-invite` | Native Medusa Admin invitation | `invite.created`, `invite.resent` | Use application-rendered content so the environment-specific invite URL is delivered without logging the token. |
| `password-reset` | Account password reset | `customer.password_reset` | Shared auth email template. |
| `email-verification` | Account email verification | `customer.email_verification` | Shared auth email template. |
| `welcome` | Customer onboarding | `customer.welcome` | Shared onboarding and first-contact template. |
| `abandoned-cart` | Cart recovery | `cart.abandoned` | Shared recovery reminder template. |
| `restock-available` | Back-in-stock alert | `restock.available` | Shared inventory alert template. |

If a template key is not in the registry, Postal still uses the provided template string and falls back to the passed content. You can also pass extra tracing data through `provider_data.metadata` and `provider_data.custom_args`:

```ts
content: {
  subject: "Order confirmation",
  html: "<p>Thanks for your order</p>",
  text: "Thanks for your order",
},
provider_data: {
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

Put the subject and bodies in `content`. It reaches the provider in memory and is never stored, whereas `provider_data` and `data` are persisted on the notification row and readable through the admin API, and bodies can carry password-reset or invite links. The provider still reads `subject`/`html`/`text` from `provider_data` when `content` lacks them, for callers that predate this.

The admin Postal settings page uses the same registry for test-send template selection, so the built-in examples stay aligned across the backend and admin UI.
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

You can trigger a direct email notification through the Postal provider programmatically using the `sendPostalEmailWorkflow`. This ensures the mail goes through the provider's standard channel and logs full delivery metadata.

```typescript
import { sendPostalEmailWorkflow } from "@uhlhosting/medusa-notification-postal"

const { result } = await sendPostalEmailWorkflow(req.scope).run({
  input: {
    to: "cosmin@example.com",
    from: "custom-sender@example.com", // Optional, defaults to POSTAL_FROM
    template: "custom-template-id",    // Optional
    provider_data: {
      subject: "Test Programmatic Email",
      html: "<p>Hello, this is a test email sent programmatically.</p>",
      text: "Hello, this is a test email sent programmatically.",
      cc: "billing@example.com",
      workflow_event: "admin.test_send",
      workflow_run_id: "wf_run_manual_123"
    }
  }
})

// Result returns the delivery info:
// { success: true, delivery: { message_id: "123", ... } }
```

The workflow moves `subject`, `html` and `text` into each notification's `content`; they are not copied into the stored `provider_data`. With several `to` recipients it creates one notification per recipient and attaches `cc`/`bcc` to the first only, so each copy address receives the message once.

## Production migration

Medusa 2.22.x (2.22.6 or later) with UI 4.2.x (4.2.13 or later) and the callback replay/publication migration are required. See [migration and deployment gates](docs/production-readiness-migration.md) before upgrading server/worker processes.
