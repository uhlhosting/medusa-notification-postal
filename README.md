# @uhlhosting/medusa-notification-postal

[![npm version](https://img.shields.io/npm/v/@uhlhosting/medusa-notification-postal.svg)](https://www.npmjs.com/package/@uhlhosting/medusa-notification-postal)
[![license](https://img.shields.io/npm/l/@uhlhosting/medusa-notification-postal.svg)](https://github.com/uhlhosting/medusa-notification-postal/blob/main/LICENSE)

A production-ready Postal notification provider for Medusa. Designed for reliable transactional email delivery through Postal's HTTP API, strong configuration validation, and native use through Medusa’s Notification Module: `createNotifications` and `sendNotificationsStep`, with no send workflow of its own.

## Contents

- [Medusa compatibility](#medusa-compatibility)
- [Installation](#installation)
- [Options](#options)
- [Usage](#usage)
- [Sending notifications](#sending-notifications)
- [Postal Webhooks](#postal-webhooks)
- [Admin API](#admin-api)
- [Upgrading](#upgrading)
- [Changelog](https://github.com/uhlhosting/medusa-notification-postal/blob/main/CHANGELOG.md)

## Medusa compatibility

The current release declares these exact peers:

| Dependency | Version |
| --- | --- |
| Medusa (`@medusajs/medusa`, `framework`, `admin-sdk`, `dashboard`, `js-sdk`, `icons`, `admin-shared`) | `2.23.1` |
| Medusa UI (`@medusajs/ui`) | `4.3.1` |
| React (the Admin stack of the Medusa dashboard) | `19.3.1` |
| Node.js | `>= 22.22.0` |

Admin extensions must be rebuilt with this dependency set. Development uses TypeScript 6.0.3 to satisfy Medusa UI's transitive type requirements.

This plugin follows its own [semantic versioning](https://semver.org/); its version does not mirror Medusa's. A plugin changes for its own reasons (features, fixes, security), and Medusa releases do not always require a plugin change, so tying the two would force empty releases and hide real breaking changes.

Compatibility is declared by the exact `@medusajs/*` peer dependency versions in `package.json`. The peers move together, and a change to the supported Medusa version is noted in the release notes. Check the table before upgrading:

| Plugin version | Medusa version | Medusa UI |
| -------------- | -------------- | --------- |
| `1.1.4` through `3.0.1` | `2.22.6` | `4.2.13` |
| `3.0.2` through `3.0.3` | `2.22.7` | `4.2.14` |
| `3.0.4` and `4.0.0` | `2.23.0` | `4.3.0` |
| `4.0.1` and later | `2.23.1` | `4.3.1` |

These rows describe declared Medusa peers, not API compatibility between plugin majors. Follow each major release's [upgrade notes](#upgrading). In particular, `4.0.0` moved to UI `4.3` and the React 19 Admin stack. A newer Medusa patch is not covered until a release qualifies it and adds a row here.

Release notes for every version are in the [changelog](https://github.com/uhlhosting/medusa-notification-postal/blob/main/CHANGELOG.md), which semantic-release updates on each release.

## Installation

```bash
npm install @uhlhosting/medusa-notification-postal
# or
pnpm add @uhlhosting/medusa-notification-postal
# or
yarn add @uhlhosting/medusa-notification-postal
```

Register the plugin and the provider as shown in [Usage](#usage), set the [environment variables](#environment-variables), then run `npx medusa db:migrate` before starting the server. pnpm projects also need the hoist and pin settings in [Admin extension and package managers](#admin-extension-and-package-managers).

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

Apart from the dedicated `DASHBOARD_POSTAL_ACTIVITY_*` variables of the capability-only `GET /dashboard/postal/activity` route (see [docs/dashboard-postal-activity.md](docs/dashboard-postal-activity.md)), no other variables are read. The template registry, the webhook tag prefix (`uhlhosting.medusa-notification-postal:`), the webhook events table (`postal_webhook_events`), the provider identifier (`notification-postal`) and the module name (`postalPlugin`) are fixed in code and cannot be overridden from the environment.

Keep the secret variables out of logs and client-visible surfaces; the admin settings endpoint never returns them.

### Sandbox mode

A staging or preview deployment sends the same mail a production one does — order confirmations, quotes, contact enquiries — to the same real customers. Set `POSTAL_SANDBOX=true` there and every recipient is replaced by the test recipient instead: the one saved in the admin settings when the process started, otherwise `POSTAL_TEST_TO`.

- `to`, `cc` and `bcc` all collapse to the single sandbox address, so nobody else is written to.
- The original addresses are preserved in `X-Postal-Sandbox-To`, `-Cc` and `-Bcc`, alongside `X-Postal-Sandbox: true`. These are applied after the caller's own headers, so a notification cannot forge or overwrite them.
- The subject is prefixed with the address it was meant for — `[sandbox: customer@example.com +3] Ihre Bestellung` — because one inbox now receives mail addressed to many different people, and the subject is the only part of that a mailbox list shows.

The switch is explicit and off by default, for two reasons:

- **`NODE_ENV` cannot stand in for it.** A typical Medusa container image sets `NODE_ENV=production` in its runtime stage, so staging, preview and production are all "production" to the running process and the value carries no signal.
- **Neither can the presence of `POSTAL_TEST_TO`.** Production sets that too — it is the recipient of the admin's *send test email* button — so defaulting to on would turn one forgotten variable in production into every customer's order confirmation landing in an internal test inbox. Silently swallowing real mail is a worse failure than the one sandbox mode prevents, so it fails closed.

If sandbox mode is on but no test recipient is configured, or the one configured is not one plain address (a list, a display name), every send fails before it reaches Postal (`Postal sandbox requires one plain ASCII test recipient` or `Postal sandbox recipient must be one plain ASCII email address`): the operator asked for a sandbox, so mail must not fall through to real people. Sandbox log lines carry recipient counts only, never addresses.

### Settings persistence

Non-secret settings edited in the admin (`from`, `base_url`, `test_to`) persist in the `postal_setting` table via the plugin module — run `medusa db:migrate` after installing. Secrets (`POSTAL_API_KEY`, `POSTAL_WEBHOOK_TOKEN`) are sourced from the environment/provider options only, are read-only in the admin UI, and are never written to disk. Changes that affect the constructed provider take effect after a backend restart. Configure Notification `dependencies: ["postalPlugin"]` as below. The module captures an immutable boot snapshot and the provider applies the saved sender and test recipient only when the saved destination exactly matches the operator-approved provider URL. Changing destinations requires updating host configuration and restarting; a mismatch blocks the provider before any request and retains the pending flag. Every save is a new settings revision. Once constructed with the snapshot, the provider acknowledges that exact revision in the background, so the restart notice clears without waiting for mail and a failed acknowledgment never fails a send. Medusa builds providers on first use, so the admin settings read resolves the provider and waits for this acknowledgment, and the first page load after a restart already shows the cleared notice; edits saved after the process started remain pending until another restart. The plugin never writes the environment into the settings row and never changes environment variables, so a field with no saved value always follows its variable. Without `dependencies: ["postalPlugin"]` the provider runs on its options and the environment alone and has no persisted settings contract. Clearing a field in the admin removes its saved override, so after the restart the value comes from the matching environment variable again; until then the admin shows a restart notice.

## Sending notifications

The plugin has no send workflow of its own. You send through Medusa's Notification Module, exactly as with any other provider: `createNotifications` in a subscriber, or `sendNotificationsStep` in a workflow. The provider is selected by `channel: "email"`.

```ts
await notificationModuleService.createNotifications({
  to: "customer@example.com",
  channel: "email",
  template: "order-placed",
  content: {
    subject: "Order confirmation",
    html: "<p>Thanks for your order</p>",
  },
})
```

### Notification fields

| Field | Use |
| --- | --- |
| `to` | One recipient address. For several recipients pass an array of notifications, one per address. |
| `channel` | `"email"`. |
| `content.subject` | Required. |
| `content.html`, `content.text` | At least one is required. A missing text part is derived from the HTML, and text-only content is wrapped in minimal, unbranded HTML. |
| `template` | A label, not a renderer. It becomes the Postal tag (`uhlhosting.medusa-notification-postal:<template>`) that attributes delivery callbacks, and defaults to `default`. |
| `from` | Optional per-message sender: one plain address, which wins over the configured sender. Anything else (a display name, a list) is rejected with `invalid_data`; use `provider_data.from_name` for the display name. |
| `attachments` | `{ filename, content, content_type? }`, where `content` is the base64-encoded file. An entry without `filename` or `content` is rejected with `invalid_data`. Postal's API has no inline (`cid`) attachments, so `disposition` and `id` are not forwarded. |
| `idempotency_key` | Yours to set (see [Idempotency](#idempotency)). |
| `trigger_type`, `resource_type`, `resource_id`, `receiver_id` | Stored by Medusa on the notification row. `trigger_type` is the place for the event name. |
| `data` | Stored by Medusa, never read by this provider. |
| `provider_data` | Postal extras only: `cc`, `bcc`, `reply_to`, `from_name`, `headers`, `custom_args`. |

**The provider does not render templates.** It never builds a message from `template` and `data`: render the subject and body in your own code and pass them in `content`. A notification without that content is rejected (`invalid_data`), so a template name alone never mails a placeholder to a customer. The [built-in templates](#template-registry) are Admin previews and test-send fixtures.

The examples below interpolate values into HTML for brevity. Escape anything that comes from a customer or the catalogue, or render with your template engine of choice.

### What Medusa stores

Medusa stores `data` **and** `provider_data` on the notification row, and both are visible to every Admin user who can read notifications. `content` is not stored.

- Put one-time tokens and links (invite, password reset, e-mail verification) in `content` only. Never put them in `data`, `provider_data.headers` or `provider_data.custom_args`.
- Send token-bearing mail from a subscriber, or from a workflow that is **not** stored. A stored workflow execution (`store: true`, or any long-running workflow) keeps the input of `sendNotificationsStep`, including `content.html`, for its retention time.
- Keep `data` small or leave it out. The provider does not need it.

### Idempotency

Medusa deduplicates by `idempotency_key`, which is unique per notification row: a key whose row is `success` or `pending` is skipped and not returned. Build one key per recipient and occasion, for example `order-placed:<order id>`. Do not reuse one key for several recipients, and include an attempt or date part when the same mail may legitimately go out again later. A key only deduplicates while its row exists (see `notification_retention_days`).

Do not retry a failed notification with the same key. With Medusa 2.22.x and 2.23.0 a key whose row is `failure` is handed to the provider again, so the mail can go out, but `createNotifications` then throws `not_found` and the row stays `failure`; every further call with that key sends another copy and throws again. (This is read from the Notification module's code, `@medusajs/notification` 2.22.7; its service is unchanged in 2.23.0.) For a deliberate retry use a new key, for example with a new attempt part.

### product.created

In a subscriber:

```ts
// src/subscribers/product-created.ts
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { Modules } from "@medusajs/framework/utils"

export default async function productCreatedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const query = container.resolve("query")
  const {
    data: [product],
  } = await query.graph({
    entity: "product",
    fields: ["id", "title"],
    filters: { id: data.id },
  })

  await container.resolve(Modules.NOTIFICATION).createNotifications({
    to: "catalogue@example.com",
    channel: "email",
    template: "product-created",
    trigger_type: "product.created",
    resource_type: "product",
    resource_id: product.id,
    idempotency_key: `product-created:${product.id}`,
    content: {
      subject: `New product: ${product.title}`,
      html: `<p>${product.title} was added to the catalogue.</p>`,
    },
  })
}

export const config: SubscriberConfig = { event: "product.created" }
```

In a workflow, with the content built in `transform()`:

```ts
// src/workflows/send-product-created.ts
import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  sendNotificationsStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"

export const sendProductCreatedWorkflow = createWorkflow(
  "send-product-created",
  function ({ id }: { id: string }) {
    const { data: products } = useQueryGraphStep({
      entity: "product",
      fields: ["id", "title"],
      filters: { id },
      options: { throwIfKeyNotFound: true },
    })

    const notifications = transform({ products }, ({ products }) => [
      {
        to: "catalogue@example.com",
        channel: "email",
        template: "product-created",
        trigger_type: "product.created",
        resource_type: "product",
        resource_id: products[0].id,
        idempotency_key: `product-created:${products[0].id}`,
        content: {
          subject: `New product: ${products[0].title}`,
          html: `<p>${products[0].title} was added to the catalogue.</p>`,
        },
      },
    ])

    return new WorkflowResponse(sendNotificationsStep(notifications))
  }
)
```

The subscriber then only runs it: `await sendProductCreatedWorkflow(container).run({ input: { id: data.id } })`.

The snippets below leave out their imports. They come from the same places: `SubscriberArgs`, `SubscriberConfig` and `MedusaContainer` from `@medusajs/framework`; `Modules` from `@medusajs/framework/utils`; `createWorkflow`, `transform`, `when` and `WorkflowResponse` from `@medusajs/framework/workflows-sdk`; `sendNotificationsStep`, `useQueryGraphStep` and `updateCartsStep` from `@medusajs/medusa/core-flows`.

### user.created

```ts
// src/subscribers/user-created.ts
export default async function userCreatedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const user = await container.resolve(Modules.USER).retrieveUser(data.id)

  await container.resolve(Modules.NOTIFICATION).createNotifications({
    to: user.email,
    channel: "email",
    template: "welcome",
    trigger_type: "user.created",
    resource_type: "user",
    resource_id: user.id,
    receiver_id: user.id,
    idempotency_key: `user-created:${user.id}`,
    content: {
      subject: "Welcome",
      text: `Hello ${user.first_name ?? ""}, your account is ready.`,
    },
  })
}

export const config: SubscriberConfig = { event: "user.created" }
```

### order.placed

Send only when the order has an e-mail address:

```ts
// src/workflows/send-order-confirmation.ts
export const sendOrderConfirmationWorkflow = createWorkflow(
  "send-order-confirmation",
  function ({ id }: { id: string }) {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: ["id", "display_id", "email", "customer_id", "currency_code", "total"],
      filters: { id },
      options: { throwIfKeyNotFound: true },
    })

    when({ orders }, ({ orders }) => Boolean(orders[0].email)).then(() => {
      const notifications = transform({ orders }, ({ orders: [order] }) => [
        {
          to: order.email!,
          channel: "email",
          template: "order-placed",
          trigger_type: "order.placed",
          resource_type: "order",
          resource_id: order.id,
          receiver_id: order.customer_id,
          idempotency_key: `order-placed:${order.id}`,
          content: {
            subject: `Order #${order.display_id} confirmed`,
            html: `<p>Thanks for your order. Total: ${order.total} ${order.currency_code.toUpperCase()}</p>`,
          },
          provider_data: { reply_to: "orders@example.com" },
        },
      ])

      sendNotificationsStep(notifications)
    })

    return new WorkflowResponse({ id })
  }
)
```

```ts
// src/subscribers/order-placed.ts
export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await sendOrderConfirmationWorkflow(container).run({ input: { id: data.id } })
}

export const config: SubscriberConfig = { event: "order.placed" }
```

### invite.created and invite.resent

One subscriber handles both events. The invite token goes into `content` only, and the mail is sent straight from the subscriber (see [What Medusa stores](#what-medusa-stores)). A resent invite must go out again, so no `idempotency_key` is set.

```ts
// src/subscribers/user-invited.ts
export default async function inviteHandler({
  event: { data, name },
  container,
}: SubscriberArgs<{ id: string }>) {
  const query = container.resolve("query")
  const config = container.resolve("configModule")
  const {
    data: [invite],
  } = await query.graph({
    entity: "invite",
    fields: ["id", "email", "token"],
    filters: { id: data.id },
  })

  const backendUrl =
    config.admin.backendUrl !== "/" ? config.admin.backendUrl : "http://localhost:9000"
  const inviteUrl = `${backendUrl}${config.admin.path}/invite?token=${invite.token}`

  await container.resolve(Modules.NOTIFICATION).createNotifications({
    to: invite.email,
    channel: "email",
    template: "admin-invite",
    trigger_type: name,
    resource_type: "invite",
    resource_id: invite.id,
    content: {
      subject: "You have been invited",
      html: `<p><a href="${inviteUrl}">Accept the invitation</a></p>`,
    },
  })
}

export const config: SubscriberConfig = {
  event: ["invite.created", "invite.resent"],
}
```

### auth.password_reset

The payload is `{ entity_id, token, actor_type }`; `entity_id` is the e-mail address with the `emailpass` provider. Customers reset in the storefront, admin users in the dashboard. Every request is a new mail, so no `idempotency_key` is set.

```ts
// src/subscribers/password-reset.ts
export default async function passwordResetHandler({
  event: { data },
  container,
}: SubscriberArgs<{ entity_id: string; token: string; actor_type: string }>) {
  const config = container.resolve("configModule")

  const urlPrefix =
    data.actor_type === "customer"
      ? config.admin.storefrontUrl || "https://storefront.example.com"
      : `${
          config.admin.backendUrl !== "/" ? config.admin.backendUrl : "http://localhost:9000"
        }${config.admin.path}`
  const resetUrl = `${urlPrefix}/reset-password?token=${data.token}&email=${encodeURIComponent(
    data.entity_id
  )}`

  await container.resolve(Modules.NOTIFICATION).createNotifications({
    to: data.entity_id,
    channel: "email",
    template: "password-reset",
    trigger_type: "auth.password_reset",
    content: {
      subject: "Reset your password",
      html: `<p><a href="${resetUrl}">Choose a new password</a>. The link expires soon.</p>`,
    },
  })
}

export const config: SubscriberConfig = { event: "auth.password_reset" }
```

### auth.verification_requested

The payload is `{ entity_id, entity_type, code, code_provider, auth_identity_id, expires_at }` (Medusa 2.17 and later). Only `entity_type: "email"` is an e-mail verification.

```ts
// src/subscribers/send-email-verification.ts
export default async function verificationHandler({
  event: { data },
  container,
}: SubscriberArgs<{ entity_id: string; entity_type: string; code: string }>) {
  if (data.entity_type !== "email") {
    return
  }

  const config = container.resolve("configModule")
  const storefrontUrl = config.admin.storefrontUrl || "https://storefront.example.com"
  const verificationUrl = `${storefrontUrl}/verify-account?token=${
    data.code
  }&email=${encodeURIComponent(data.entity_id)}`

  await container.resolve(Modules.NOTIFICATION).createNotifications({
    to: data.entity_id,
    channel: "email",
    template: "email-verification",
    trigger_type: "auth.verification_requested",
    content: {
      subject: "Verify your email address",
      html: `<p><a href="${verificationUrl}">Verify your email address</a></p>`,
    },
  })
}

export const config: SubscriberConfig = { event: "auth.verification_requested" }
```

### Abandoned carts (scheduled job)

There is no Medusa event for an abandoned cart: a scheduled job finds the carts and runs a workflow. Each reminder needs a key per cart **and per attempt**; a key per cart alone would block every later reminder for that cart, and a failed key must not be reused (see [Idempotency](#idempotency)). Here the attempt is the run date.

The workflow handles **one cart**: it sends the reminder and then marks the cart, and the job runs it once per cart. A cart whose send fails is therefore the only one left unmarked. It is picked up by the next daily run under a new key, while the carts that were delivered are already marked and are not mailed again.

```ts
// src/workflows/send-abandoned-cart.ts
type Input = {
  attempt: string // e.g. "2026-11-14"
  cart: { id: string; email: string; customer_id?: string | null; metadata?: Record<string, unknown> | null }
}

export const sendAbandonedCartWorkflow = createWorkflow(
  "send-abandoned-cart",
  function (input: Input) {
    const notifications = transform({ input }, ({ input: { cart, attempt } }) => [
      {
        to: cart.email,
        channel: "email",
        template: "abandoned-cart",
        trigger_type: "cart.abandoned",
        resource_type: "cart",
        resource_id: cart.id,
        receiver_id: cart.customer_id,
        idempotency_key: `abandoned-cart:${cart.id}:${attempt}`,
        content: {
          subject: "You left items in your cart",
          html: `<p><a href="https://storefront.example.com/cart/recover/${cart.id}">Return to your cart</a></p>`,
        },
      },
    ])

    sendNotificationsStep(notifications)

    // Mark the cart so the next job run skips it.
    const updates = transform({ input }, ({ input: { cart, attempt } }) => [
      {
        id: cart.id,
        metadata: { ...cart.metadata, abandoned_notification: attempt },
      },
    ])
    updateCartsStep(updates)

    return new WorkflowResponse({ attempt: input.attempt })
  }
)
```

```ts
// src/jobs/send-abandoned-cart-notification.ts
export default async function abandonedCartJob(container: MedusaContainer) {
  const query = container.resolve("query")
  const logger = container.resolve("logger")
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: ["id", "email", "customer_id", "metadata", "items.id"],
    filters: {
      updated_at: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      email: { $ne: null },
      completed_at: null,
    },
    pagination: { take: 100 },
  })

  const attempt = new Date().toISOString().slice(0, 10)

  for (const cart of carts) {
    if (!cart.email || !cart.items?.length || cart.metadata?.abandoned_notification) {
      continue
    }

    const { errors } = await sendAbandonedCartWorkflow(container).run({
      input: { attempt, cart: { ...cart, email: cart.email } },
      throwOnError: false,
    })
    if (errors.length) {
      // Left unmarked: tomorrow's run tries this cart again under a new key.
      logger.warn(`Abandoned-cart reminder failed for cart ${cart.id}`)
    }
  }
}

export const config = { name: "abandoned-cart-notification", schedule: "0 0 * * *" }
```

Two limits remain. A second run on the same day skips the carts already delivered (same key), but a cart whose send failed that day is not retried cleanly until the date changes. And if the send succeeds but marking the cart fails, the next day's run mails that cart again.

When you do pass several notifications in one array, Medusa sends them in parallel, one Postal request each. If one fails, the call throws after the others were sent, and `sendNotificationsStep` has no compensation: on a retry with the same keys the delivered entries are skipped, and the failed one needs a new key.

### Attachments

```ts
import { readFile } from "node:fs/promises"

await notificationModuleService.createNotifications({
  to: "customer@example.com",
  channel: "email",
  template: "invoice",
  content: { subject: "Your invoice", text: "Your invoice is attached." },
  attachments: [
    {
      filename: "invoice.pdf",
      content_type: "application/pdf",
      content: (await readFile("/tmp/invoice.pdf")).toString("base64"),
    },
  ],
})
```

`content_type` defaults to `application/octet-stream`. The provider sets no size limit of its own; Postal's message size limit applies.

### cc, bcc, reply_to and other Postal extras

```ts
await notificationModuleService.createNotifications({
  to: "customer@example.com",
  from: "orders@example.com", // optional; one plain address
  channel: "email",
  template: "order-placed",
  content: { subject: "Order confirmation", html: "<p>Thanks for your order</p>" },
  provider_data: {
    from_name: "Example Store",
    reply_to: "support@example.com",
    cc: "billing@example.com",
    bcc: ["archive@example.com"],
    headers: { "X-Trace-Id": "trace_123" },
    custom_args: { order_id: "ord_123" },
  },
})
```

- `from_name` formats the sender as `Name <email>`.
- `cc` and `bcc` take one address or a list.
- `headers` forwards `X-*`, `Reply-To`, `List-Unsubscribe`, `List-Unsubscribe-Post`, `Message-ID`, `In-Reply-To`, `References` and `MIME-Version`; other names are dropped.
- `custom_args` become `X-Postal-Custom-Arg-<name>` headers. Only string, number and boolean values are sent.
- `reply_to` is forwarded to Postal as both the `reply_to` field and the `Reply-To` header when it is exactly one bare printable-ASCII address (surrounding whitespace is trimmed). Anything else (a display name, a list, CR/LF, non-ASCII or invisible characters) is dropped and a warning is logged that names no address; the message is still sent, without a reply path. A `Reply-To` entry in `provider_data.headers` (in any letter case) gets the same check and is dropped the same way when it is not one plain address. When `reply_to` is valid it replaces any such header, and at most one `Reply-To` is sent. This makes it safe to pass a customer-supplied address, such as a contact-form enquirer's, either way.

A `provider_data` that still carries `subject`, `html`, `text` or `from` is rejected with `invalid_data` and a pointer to the [3.0.0 upgrade](#300-upgrade).

### Out of scope

These appear in Medusa's notification guides and are not something an e-mail provider for Postal does:

- **Admin feed notifications** (`channel: "feed"`, template `admin-ui`): register Medusa's Local provider for the `feed` channel. Register Postal for `email` only.
- **Slack** and **SMS** channels: use a provider for that channel.
- **Mailchimp audiences and campaigns**: Postal has no audience or list API. Query the recipients yourself and send one notification per address.
- **SendGrid `personalizations`** and provider-side dynamic templates: send one notification per recipient, with the rendered content.

### Stored workflow executions

Two plugin workflows are stored, with a retention of seven days (`retentionTime: 604800`), so you can inspect them under **Settings → Workflows**:

- `send-postal-test`: the Admin test send. Its execution holds everything the operator entered for those seven days: the recipients, cc/bcc, `reply_to`, sender name, custom headers, `custom_args`, subject and message body, plus the per-recipient `idempotency_key`, which contains the recipient address. The body is held once in the workflow input and once more per recipient in the step results, so a test with a large body and many recipients makes a large execution record. `POST /admin/postal/send-test` returns the execution's `transaction_id`.
- `record-postal-webhook`: one execution per callback the webhook route accepts, holding redacted delivery metadata only. That includes callbacks the plugin then ignores and does not record as an event: messages not tagged by this plugin (other senders on the same Postal server), unknown statuses, and opens and clicks when `ignore_engagement_webhooks` is on. That option stops the event row and the `postal.*` event, not the stored execution.

The other plugin workflows (`save-postal-settings`, `publish-postal-webhook` and the two purge workflows) are not stored.

Stored executions and their retention are a feature of Medusa's Workflow Engine Module. Use the Redis Workflow Engine in production, and always when more than one instance (server and worker, or several replicas) runs: the in-memory engine is meant for development and a single process.

### Exported workflows

`@uhlhosting/medusa-notification-postal/workflows` exports the maintenance workflows, not a send workflow:

| Workflow | Input | Notes |
| --- | --- | --- |
| `savePostalSettingsWorkflow` | `{ auth_type?, from?, base_url?, test_to? }` | Hook `postalSettingsSaved` receives `{ settings }` (public settings, no secrets); throwing rolls the settings row back. |
| `publishPostalWebhookWorkflow` | `{ id }` (a recorded webhook event id) | Returns `{ id, published }`. |
| `postalPurgeExpiredNotificationsWorkflow`, `postalPurgeWebhookEventsWorkflow` | see [Plugin options](#plugin-options) | Run by the retention jobs. |

The package root also exports the type `PostalProviderData` for typing `provider_data`.

## Postal Webhooks

The plugin now exposes a public ingestion endpoint for Postal delivery lifecycle webhooks:

```text
POST /postal/webhooks/<postal-webhook-token>
```

The exact tokenized URL (with a copy button) is shown on the Postal admin activity page once `POSTAL_WEBHOOK_TOKEN` is set. The absolute callback URL is built only from a configured backend origin (`MEDUSA_BACKEND_URL`, then `VITE_BACKEND_URL`) — request headers are never trusted for it, and when no origin is configured only the callback path is shown. The settings screen intentionally only shows the callback path so the secret stays out of the configuration surface.

Postal 3.3.7 and later refuse to send webhooks to private, loopback, link-local and other reserved addresses (RFC 1918, 100.64/10, 127/8, 169.254/16, ::1, fc00::/7, fe80::/10, ...) unless the destination host or IP/CIDR range is listed in Postal's `postal.allowed_request_destinations` (env `POSTAL_ALLOWED_REQUEST_DESTINATIONS`). If your Medusa callback URL resolves to an internal address, for example a cluster-internal service, add it there; otherwise Postal never reaches Medusa and nothing is logged on the Medusa side.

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

### Template registry

The template name of a notification is a label: it becomes the Postal tag (`uhlhosting.medusa-notification-postal:<template>`) that attributes delivery callbacks. Any name works, with the content you pass (see [Sending notifications](#sending-notifications)).

The plugin ships example content for common notification flows. It is used by the Admin template preview and the test-send form only, never on the delivery path:

| Template | Purpose | Trigger | Notes |
| --- | --- | --- | --- |
| `default` | Untemplated notifications | Any notification without a template name | The tag used when no template name is given; content always comes from the caller. |
| `postal-test` | Provider transport validation | `postal.example.test` (plugin) | Used for operator sends and transport checks. |
| `postal-admin-test` | Admin settings validation | `postal.admin.test_send` (plugin) | The `trigger_type` of every Admin test send. |
| `order-placed` | Customer order confirmation | `order.placed` | Medusa event. |
| `admin-invite` | Medusa Admin invitation | `invite.created`, `invite.resent` | Medusa events. Render the invite URL into `content` only. |
| `password-reset` | Account password reset | `auth.password_reset` | Medusa event. |
| `email-verification` | Account email verification | `auth.verification_requested` | Medusa event. |
| `welcome` | Onboarding | `user.created` | Medusa event. |
| `abandoned-cart` | Cart recovery | `cart.abandoned` (project workflow) | Not a Medusa event: a scheduled job in your project. |
| `restock-available` | Back-in-stock alert | `restock.available` (project workflow) | Not a Medusa event: emitted by your project. |

A test send from the Admin always carries a complete message: the selected example when you leave the body empty, otherwise exactly your HTML and/or text (never mixed with the example). The sender is always the configured one. The form also takes `cc`, `bcc`, a sender name, a reply-to address, custom `headers` and `custom_args`, and the template preview shows the example as a native notification payload.

## Admin API

Every `/admin` route requires an authenticated Medusa admin user (session, bearer token or secret API key). Secrets never appear in a response.

| Method and path | Query or body | Response |
| --- | --- | --- |
| `GET /admin/plugin-settings/postal` | | `{ settings }`: effective non-secret settings, `configured` booleans for secrets, `pending_restart` |
| `POST /admin/plugin-settings/postal` | `{ auth_type?, from?, base_url?, test_to? }` (an empty string clears a saved override) | `{ settings }` with `pending_restart: true` |
| `POST /admin/postal/send-test` | `to`, `template`, `subject`, `html`, `text`, `cc`, `bcc`, `from_name`, `reply_to`, `headers`, `custom_args` (all optional; body up to 5 MB) | `{ transaction_id, to, delivery }`; `transaction_id` is the stored `send-postal-test` execution |
| `GET /admin/postal/health` | | `{ health: { status: "ok", auth_type, mode } }`, or `503` `{ health: { status: "unavailable" } }` |
| `GET /admin/postal/notifications` | `limit` (1–100, default 20), `offset`, `status` (`pending`, `success`, `failure`), `q` (matches `template` or `external_id`) | `{ notifications, count, limit, offset }`, newest first |
| `GET /admin/postal/webhooks` | `limit` (1–100, default 25), `offset`, `status`, `event_type`, `q` (matches `message_id`) | `{ events, count, limit, offset }`, newest first |
| `GET /admin/postal/webhook-url` | | `{ webhook: { path, callback_url } }`; `404` without `POSTAL_WEBHOOK_TOKEN` |
| `GET /admin/postal/messages/:id` | numeric Postal message id | `{ message: { id, status, details, deliveries } }` (allowlisted fields); `400` for a non-numeric id, `404` for an id this plugin did not send or an unknown one |

`/admin/postal/notifications` lists only notifications sent by the `postal` provider and selects `id`, `channel`, `template`, `status`, `external_id`, `provider_id` and `created_at`: never recipients, template data or provider payloads. `/admin/postal/webhooks` selects only `id`, `event_type`, `status`, `message_id`, `occurred_at` and `created_at`. Both reject any other query parameter, including `fields` and `order`.

## Upgrading

Run `npx medusa db:migrate` after every upgrade before starting the server.

### 4.x

- **4.0.0** requires Medusa `2.23.0` and the React 19 Admin stack (UI `4.3`); **4.0.1** moved the exact peers to Medusa `2.23.1` and UI `4.3.1`. Upgrade Medusa and the plugin together and rebuild the Admin.
- **4.0.2** changes three behaviours:
  - Sandbox mode (`POSTAL_SANDBOX=true`) with no test recipient now fails every send instead of mailing the real recipients ([Sandbox mode](#sandbox-mode)).
  - `GET /admin/postal/messages/:id` opens only messages this plugin sent (a local `postal` notification with that `external_id` and the plugin tag); any other id answers `404`, and the response carries an allowlist of delivery fields.
  - Admin test-send bodies and notification HTML are capped at 2 MiB measured in UTF-8 bytes; the settings `base_url` also refuses an empty `?`/`#` and control characters.

### 3.0.0 upgrade

3.0.0 is native only: the plugin no longer has a send workflow or a content contract of its own. You send through Medusa's Notification Module (see [Sending notifications](#sending-notifications)), and a notification that still uses the 2.x shape fails with `invalid_data` instead of being sent differently.

| 2.x | 3.0.0 |
| --- | --- |
| `sendPostalEmailWorkflow` | Removed. Use `sendNotificationsStep` from `@medusajs/medusa/core-flows` in your own workflow, or `createNotifications` in a subscriber. Pass one notification per recipient. |
| Hooks `postalNotificationsBuilt`, `postalEmailSent` | Removed. Put the logic in your own workflow steps before and after `sendNotificationsStep`. |
| `provider_data.subject`, `.html`, `.text` | `content.subject`, `content.html`, `content.text`. A leftover field is rejected. |
| `provider_data.from` | `from` on the notification: one plain address, validated. A leftover field is rejected. |
| `provider_data.from_name`, `.reply_to`, `.cc`, `.bcc`, `.headers`, `.custom_args` | Unchanged. |
| `provider_data.workflow_event` | `trigger_type` on the notification. |
| `provider_data.workflow_run_id` | No one-to-one replacement. For tracing, use the transaction id of your own workflow execution. For deduplication, set an `idempotency_key` you build per recipient (see [Idempotency](#idempotency)); a run id reused across recipients would collide, because the key is unique per notification row. |
| `provider_data.metadata` | Removed; it was stored but never sent. Use `resource_type`/`resource_id`, or `custom_args` for values that should travel as headers. |
| `idempotency_key` derived by the plugin (`postal:<run>:<template>:<to>`) | Yours to set. Only the Admin test send still derives one (`postal:test:<transaction id>:<template>:<to>`). |
| Attachment without `filename` or `content` was dropped | Rejected with `invalid_data`. |
| `POST /admin/postal/send-test` body field `metadata` | Removed; the request is rejected (`400`). |
| `POST /admin/postal/send-test` response `workflow_run_id` | Renamed to `transaction_id`. |

Also new:

- **Stored executions.** `send-postal-test` and `record-postal-webhook` are stored for seven days; see [Stored workflow executions](#stored-workflow-executions) for what they hold and the Workflow Engine requirement.
- **Postal's error code in failures.** A rejected send reads `Postal API request failed (HTTP 200, UnauthenticatedFromAddress)`; the provider's message text is still never echoed.
- **Rows written by 2.x.** Notification rows created before the upgrade keep the full `provider_data` they were sent with, including subjects and bodies, and with them any invite, reset or verification links. Medusa shows them to Admin users who can read notifications. Set `notification_retention_days` (see [Plugin options](#plugin-options)) to purge old rows.

### Production migration

The Medusa and UI versions in [Medusa compatibility](#medusa-compatibility) and the callback replay/publication migration are required. See [migration and deployment gates](docs/production-readiness-migration.md) before upgrading server/worker processes.

### 2.0.0 upgrade notes: native module, provider and job behaviour

These notes describe the upgrade to 2.0.0. Where they mention `sendPostalEmailWorkflow`, content in `provider_data` or `workflow_run_id`, the [3.0.0 upgrade](#300-upgrade) supersedes them.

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
- **New admin peer dependencies.** `@medusajs/dashboard` (`2.22.7`), `react-hook-form` (`7.83.0`) and `@hookform/resolvers` (`6.0.0`), the versions the dashboard ships. pnpm projects should extend their hoist pattern and pins as described in [Admin extension and package managers](#admin-extension-and-package-managers).
