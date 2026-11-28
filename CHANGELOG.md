# Changelog

## Unreleased

- Preserve unpublished callback receipts and rows with publication lease metadata during webhook retention purge. Published, unleased rows keep the configured creation-time cutoff; notification retention is unchanged.
- **Changed:** workflow sends no longer copy the subject and bodies into the notification's `provider_data` and `data`. Those are stored on the notification row and returned by the admin API, and bodies can carry password-reset or invite links; the content now travels only in `content`, which reaches the provider in memory and is never stored. Anything that read `data.html`/`data.text` from stored notifications loses them for new rows; existing rows are unchanged (`notification_retention_days` can purge them). The `sendPostalEmailWorkflow` input is unchanged.
- A multi-recipient send attaches `cc`/`bcc` to the first per-recipient notification only. Every notification carried them, so each copy address received one message per `to` recipient.
- Template names are looked up as own registry keys. A custom or mixed-case name in an admin test send now borrows the matching (or the admin-test) example instead of failing, and inherited names such as `constructor` resolve to the default template instead of a `TypeError`.
- **Changed:** sandbox mode fails closed. With `POSTAL_SANDBOX=true` and no single bare test recipient, every send now fails with `Postal sandbox requires one plain ASCII test recipient` instead of going to the real recipients. The recipient saved in the admin settings (boot snapshot) wins over `POSTAL_TEST_TO`, and the display-name form is rejected. Staging setups with sandbox on and no recipient must configure one.
- **Changed:** Medusa peers are same-minor ranges (`~2.22.6`, `@medusajs/ui ~4.2.13`) instead of exact pins, so 2.22.x patch releases install; 2.23 is not admitted until verified. The GitHub-only 2.23.0 `js-sdk`/`admin-shared` peers, which no host could satisfy, are reverted. The admin bundle's runtime singletons pin the dashboard 2.22.x versions (`@tanstack/react-query ~5.64.2`, `react-router-dom 7.18.2`, `react-i18next ~13.5.0`) so npm installs one shared copy, a `react ^18.3.1` peer is declared, and the unused bare `zod` peer is dropped.
- A valid `Reply-To` passed only in `provider_data.headers` is also sent as Postal's `reply_to` field; Postal deleted the header when `reply_to` was empty.
- Caller headers can no longer smuggle `X-Postal-Sandbox*` names in another letter case or with `_` for `-`.
- `from_name` is quoted when it contains RFC 5322 specials, so `Example Store, Inc.` no longer yields a From header read as two mailboxes.
- The `base_url` guard strips every trailing dot (`localhost..`), judges IPv4-compatible, IPv4-translated and NAT64 IPv6 literals by their embedded IPv4, and refuses control characters. Credentials, query and fragment were already refused at save, persistence and boot (#98).
- The admin webhook callback URL percent-encodes the token, so tokens with `/ ? # %` work.
- The dashboard activity replay ledger keeps identifiers for the assertion's full lifetime plus 60 s, so a replica with a lagging clock cannot accept a replay.
- Retention jobs warn (counts only) when a run stops at its 100,000-row limit, and the webhook purge also removes published rows an earlier migration soft-deleted.
- Webhook replays are confirmed by re-reading the replay key instead of parsing Medusa's error text.
- The plain-text fallback uses one shared, attribute-aware, linear HTML scanner (comments, quoted `>`, `/` in tags, `--!>`, unbalanced quotes); HTML that strips to nothing no longer leaks style, script or comment text into `plain_body`. Notification HTML and admin test bodies are capped at 2 MiB measured in UTF-8 bytes. `&amp;` is decoded last, so double-encoded entities decode once.
- Security fixes merged on GitHub (#89-#99): GitLab's "Password in URL" secret rule is enabled again; a blank, duplicated or non-base64 `X-Postal-Signature-256` no longer falls back to SHA1; `GET /admin/postal/webhook-url` sends no-store headers; `ignore_engagement_webhooks` also drops engagement callbacks carrying a delivery-like status; the replay digest of UUID-less bodies uses a budgeted iterative canonical JSON; admin message inspection requires a local postal notification mapping and the plugin tag and returns an allowlisted projection; the Activity page no longer builds a tokenized URL on the client; the npm publish workflow verifies the protected tag, SHA and `main` ancestry before installing anything.
- The lockfile and `tsconfig` `types` were repaired after the TypeScript 6 bump, which had broken every frozen install and the build.

- Send-side and webhook-side now share one `POSTAL_WEBHOOK_TAG_PREFIX`. The provider declared its own copy of the literal the webhook matcher tests with `startsWith`, so a one-sided edit would have left sends working while every inbound callback was silently dropped as "not from this plugin".
- Saving settings costs one database round trip instead of four. `persistPostalSettings` read the settings, re-read the row for an existence check, wrote, then re-read to build its return value; the returned snapshot is now built from the values just written plus the environment secrets. A "save + test" admin request drops from five reads to one, since the test path reuses the workflow's returned snapshot.
- Inbound webhooks normalize their payload once instead of twice — the `sent`-and-from-this-plugin gate ran the full ~20-key normalization pass, then `recordPostalWebhookEvent` ran it again.
- The tokenized webhook route now calls `handlePostalWebhookPost`, which previously had no production caller: the route reimplemented the identical response contract, so the handler's tests covered a copy rather than the shipped endpoint.
- Template example payloads and the template option list are module-level constants instead of being rebuilt on every call, and the admin settings page memoizes its per-template lookups — that page has ~15 controlled inputs, so they were re-running on every keystroke.
- Module resolution (`try { resolve } catch { null }`) was copy-pasted at five call sites and is now `resolvePostalModule()`; `toAbsoluteOrigin` was duplicated between the admin bundle and an API route; nine route entries repeated the same `authenticate("user", [...])` argument list.
- The boot loader and the send workflow re-declared types that `modules/postal/settings.ts` and the send step already export.

## 0.3.4 - 2026-08-10

- Update the release tooling to `semantic-release` 25.0.9. Build-time only — no runtime or Medusa-facing change. (The commit subject says 25.0.8, the patch that was open at the time; 25.0.9 had landed by the time the range resolved.)

## 0.3.3 - 2026-08-09

- Accept the i18next version Medusa actually ships. The admin extension calls `addResourceBundle` on i18next's default singleton — the instance `@medusajs/dashboard` creates, currently i18next `23.7.11` — but the peer range demanded `^26.3.6`, which excludes it, so installing this plugin with npm raised an `ERESOLVE` conflict against the host project's own Medusa install. The peer is now `>=23.2.3`, the same constraint `react-i18next@13.5.0` declares.
- Replace the real mailboxes used in two README send examples with `example.com` placeholders.
- Stop tracking the compiled `.medusa` bundle in git; it is rebuilt by CI before packing and still ships in the published package.

## 0.3.2 - 2026-08-09

- Keep pnpm's supply-chain verification (`minimumReleaseAge`, 24h by default since pnpm 11) enabled on the npm publish path. Registry throttling is handled by exempting only the `@medusajs/*` scope from the release-age check, so every other dependency is still quarantined before it can enter a published build.
- Ship `CHANGELOG.md` inside the published package. The `files` array overrides `.npmignore`, so releases up to and including `0.3.1` did not contain it despite the README linking to it.
- Ignore major-version bumps for the packages the Medusa admin dashboard pins and shares with this plugin at runtime (`react`, `react-dom`, `react-router-dom`, `react-i18next` and their types), and for `@types/node`, which tracks the minimum supported runtime rather than the newest release.

## 0.3.1 - 2026-08-09

> **Note for npm users.** The public npm registry was last updated at `0.1.7`. Releases `0.1.13` through `0.3.0` were published to the GitLab package registry only; this release brings npmjs back in sync. The entries below cover everything between `0.1.7` and `0.3.1`, so upgrading directly from `0.1.7` means adopting all of them at once — most notably the `0.1.18` removal of runtime `.env` writing and the `0.3.1` move to Medusa 2.18 peer dependencies.

- Require Medusa `2.18.0` peer dependencies (`@medusajs/framework`, `@medusajs/medusa`, `@medusajs/admin-sdk`, `@medusajs/js-sdk`, `@medusajs/icons`) and `@medusajs/ui` `4.2.0`. Consumers on Medusa 2.17.x should stay on `0.3.0`.
- Validate admin route query parameters through `validateAndTransformQuery` and read `req.validatedQuery`, matching the 2.18 HTTP contract; the admin webhook-events route now applies a validated, bounded `limit`.
- Replace `z.record(..., z.any())` with `z.record(..., z.unknown())` in the admin request schemas and export the schemas for reuse.
- Document the explicit `@uhlhosting/medusa-notification-postal/providers/postal` subpath in the `medusa-config.ts` example.
- Document the native admin invitation template usage.

## 0.3.0 - 2026-07-29

- Add a native admin invitation email template so Medusa's built-in admin invite flow renders through Postal.

## 0.2.3 - 2026-07-18

- Refresh compatible development tooling, including TypeScript 5.9.3 and current patch releases.
- Defer breaking upgrades to React 19, ESLint 10, TypeScript 7, React Router 7, react-i18next 17, c8 12, and Node.js 26 types.
- Treat `chore(deps)` commits as patch releases so dependency refreshes ship on their own.
- Make the commit checks run in minimal CI images.

## 0.2.2 - 2026-07-13

- Resolve the Postal provider through the notification module instead of direct container lookup, fixing provider resolution in consuming backends.

## 0.2.1 - 2026-07-13

- Restore admin authentication on the Postal admin routes and fix provider resolution for the settings and test-send surfaces.

## 0.2.0 - 2026-07-13

- Persist Postal delivery/webhook events through a `postal_webhook_events` DML model (removing raw SQL and the PG-connection probing helper). Recording is now idempotent, and each recorded event emits a best-effort `postal.<status>` event on the event bus for subscribers.
- Add a notification `idempotency_key` (workflow run id + template + recipient) so workflow retries do not send duplicate emails.
- Surface SAST and Secret Detection results on merge requests via a `security:report` job (job-log summary plus downloadable report artifacts), and fail the release job fast with a clear message when `GITLAB_TOKEN` is missing.

## 0.1.19 - 2026-07-12

- Scope npm provenance to the public npmjs publish only; the GitLab package registry publish no longer requests provenance it cannot issue.

## 0.1.18 - 2026-07-10

- Replace runtime `.env` writing with a `postal_setting` DML model persisted through the plugin module service. Non-secret settings (`from`, `base_url`, `test_to`) are stored in the database; secrets (`POSTAL_API_KEY`, `POSTAL_WEBHOOK_TOKEN`) are sourced from the environment only and are now read-only in the admin UI. A boot loader reconciles persisted settings into the process environment. **This removes the previous behavior of writing the backend `.env` file, which failed on read-only/containerized filesystems and non-monorepo layouts.**
- Fix a crash on the Postal admin settings page caused by referencing the settings query result before its declaration.
- Add `@medusajs/js-sdk` as an explicit dependency (previously imported by the admin client but undeclared).
- Typecheck the admin extension in CI and emit TypeScript declarations during the build so the advertised `types`/`exports` entry points now resolve for consumers; `verify-release` asserts the declarations ship.
- Reject CR/LF characters in the sender address, subject, and recipients, and validate the provider `base_url` protocol.
- Validate and size-cap (512 KB) the public Postal webhook payload.
- Delegate the admin message-inspection route to the notification provider instead of a duplicated Postal HTTP client.
- Report the configured `auth_type` (`smtp-api`) from the health snapshot.
- Loosen the `zod` peer dependency to `^4.4.3`, document all `POSTAL_*` environment variables, and correct the single-auth-mode guidance.

## 0.1.17 - 2026-07-09

- Revamp the Postal admin settings layout and improve its mobile UX.
- Make the GitHub mirror job manual so tags are mirrored deliberately rather than on every pipeline.

## 0.1.13 - 0.1.16 - 2026-07-02

- Publish the package to the GitLab package registry ahead of the GitHub mirror, and align the npm publish guard with the sibling plugins (tag must match the package version and be reachable from `main`).
- Verify that a mirrored release tag resolves to the commit the pipeline validated, and restrict which tags may be pushed to the GitHub mirror.
- Enforce TLS for SMTP transports and require admin authentication for the test-send route.
- Harden Postal settings and webhook persistence, resolve the Postal env path at runtime, and stop committing compiled build artifacts.
- Improve the Postal template browser and extend email configuration, customizable test payloads, and webhook event handling.
- Restore GitLab coverage badge reporting, switch coverage to c8, and broaden settings/workflow test coverage.
- Add GitHub issue/PR templates, contributing guidelines, and a code of conduct; correct the LICENSE copyright holder.
- Releases `0.1.14` through `0.1.16` were version bumps to exercise the release pipeline and contain no functional changes.

## 0.1.12 - 2026-07-02

- Remove prefilled CC, BCC, reply-to, sender, and advanced payload sample values from the Postal admin test-send UI.
- Keep admin test sends on the native `send-postal-email` workflow path with workflow trace metadata.
- Tag Postal API sends from this plugin and only record tagged `message.sent` webhook callbacks.
- Add settings-route and webhook-filter regression coverage.

## 0.1.7

- Refresh the Postal admin and settings route icons with a branded inline SVG.

## 0.1.0

- Initial public release of `@uhlhosting/medusa-notification-postal`.
- Added Postal notification provider support for the Postal API auth mode.
- Added Medusa admin settings UI for Postal configuration and delivery testing.
- Added workflow-tracked notification sends with `provider_data` trace metadata.
- Added Postal health and message inspection endpoints for runtime validation.
- Added package-local MIT licensing and repository-scoped npm naming.
