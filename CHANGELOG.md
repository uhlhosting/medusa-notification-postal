# Changelog

## [4.0.4](https://github.com/uhlhosting/medusa-notification-postal/compare/v4.0.3...v4.0.4) (2026-11-29)


### Bug Fixes

* **admin:** hide the empty filter bar of the tables ([74b216a](https://github.com/uhlhosting/medusa-notification-postal/commit/74b216a1877f5b2d5a907de5131aa83815e45b1e))

## [4.0.3](https://github.com/uhlhosting/medusa-notification-postal/compare/v4.0.2...v4.0.3) (2026-11-29)

### Bug Fixes

* **admin:** fit the templates table into its column on the settings page ([1c9831e](https://github.com/uhlhosting/medusa-notification-postal/commit/1c9831e966ec0dea09ea8ffe5f64bbff1b9df6d4))

## [4.0.2](https://github.com/uhlhosting/medusa-notification-postal/compare/v4.0.1...v4.0.2) (2026-11-29)

Brings the fixes that had landed only on the GitHub mirror ([#89](https://github.com/uhlhosting/medusa-notification-postal/pull/89)–[#102](https://github.com/uhlhosting/medusa-notification-postal/pull/102)) into 4.x.

### Bug Fixes

* **admin:** forbid caching the tokenized webhook URL ([ab9abb4](https://github.com/uhlhosting/medusa-notification-postal/commit/ab9abb424f686247677da6533e412338d5f8cafd)), from [#97](https://github.com/uhlhosting/medusa-notification-postal/pull/97)
* **admin:** inspect only Postal messages this plugin sent, through an allowlist ([da93926](https://github.com/uhlhosting/medusa-notification-postal/commit/da93926fcb48b080281437e724ed5ecbc5e22802)), from [#94](https://github.com/uhlhosting/medusa-notification-postal/pull/94)
* **postal:** fail closed when sandbox mode has no test recipient ([d7f4db8](https://github.com/uhlhosting/medusa-notification-postal/commit/d7f4db8916208926c7d93f239fe85e97f2162715)), from [#93](https://github.com/uhlhosting/medusa-notification-postal/pull/93)
* **postal:** keep comments and quoted ">" out of the plain-text fallback, cap HTML in bytes ([9a112f5](https://github.com/uhlhosting/medusa-notification-postal/commit/9a112f52cae46cd074c11b54dd5848a0f5d5bcae)), from [#90](https://github.com/uhlhosting/medusa-notification-postal/pull/90), [#101](https://github.com/uhlhosting/medusa-notification-postal/pull/101) and [#102](https://github.com/uhlhosting/medusa-notification-postal/pull/102)
* **provider:** keep header Reply-To, reserve sandbox headers, quote from_name, tighten the localhost guard ([c4800d6](https://github.com/uhlhosting/medusa-notification-postal/commit/c4800d68974812f6377ef353b9e13eb4aa77d400))
* **retention:** purge webhook rows an earlier migration soft-deleted ([02827a9](https://github.com/uhlhosting/medusa-notification-postal/commit/02827a9465b79052a6050c4f3034bfdfcc6e0e99))
* **retention:** warn when a purge run stops at its row limit ([785db3b](https://github.com/uhlhosting/medusa-notification-postal/commit/785db3bd50224fcf8499498401c3dbb37d58bde5))
* **settings:** refuse unsafe base_url values at admin save and provider boot ([48a615a](https://github.com/uhlhosting/medusa-notification-postal/commit/48a615a8fdc2eba060934bcf4470770fa78771ad)), from [#98](https://github.com/uhlhosting/medusa-notification-postal/pull/98)
* **webhooks:** bound the replay digest of UUID-less callbacks ([5e641d4](https://github.com/uhlhosting/medusa-notification-postal/commit/5e641d443b43fbcb454aa0278b35cf47d7cce0e0)), from [#95](https://github.com/uhlhosting/medusa-notification-postal/pull/95)
* **webhooks:** drop engagement callbacks that carry a delivery-like status ([47813fd](https://github.com/uhlhosting/medusa-notification-postal/commit/47813fd3978e10833c14f4fb9653b864926268f6)), from [#96](https://github.com/uhlhosting/medusa-notification-postal/pull/96)
* **webhooks:** never fall back to the SHA1 signature after a blank, duplicated or invalid SHA256 header ([6a92418](https://github.com/uhlhosting/medusa-notification-postal/commit/6a9241824af0d16f909eab2e0459f8950201912f)), from [#99](https://github.com/uhlhosting/medusa-notification-postal/pull/99)
* **dashboard:** keep activity replay identifiers past the assertion lifetime ([a5d35f3](https://github.com/uhlhosting/medusa-notification-postal/commit/a5d35f3429e8a5c5fc8fd4016b27e39b6d26c32a))
* **workflows:** send test cc/bcc once, not once per recipient ([b92be1c](https://github.com/uhlhosting/medusa-notification-postal/commit/b92be1ca56b9fae062e9b82fb708d02e66d212e6))

The GitLab release notes for 4.0.2 also list commits from a GitHub branch built on 1.x (for example a Medusa 2.22 peer baseline). The merge into 4.x superseded them; 4.0.2 requires Medusa 2.23.1.

## [4.0.1](https://github.com/uhlhosting/medusa-notification-postal/compare/v4.0.0...v4.0.1) (2026-11-27)

## [4.0.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v3.0.4...v4.0.0) (2026-11-20)

### Bug Fixes

* **release:** require Medusa 2.23 as a major release ([704fb68](https://github.com/uhlhosting/medusa-notification-postal/commit/704fb6842e973faa93a3c8b50ced57876152c024))

### BREAKING CHANGES

* **release:** Require Medusa 2.23.0 and the coordinated React 19 Admin dependency set.

## [3.0.4](https://github.com/uhlhosting/medusa-notification-postal/compare/v3.0.3...v3.0.4) (2026-11-20)

### Bug Fixes

* **admin:** support Medusa 2.23 mutation callbacks ([fb58727](https://github.com/uhlhosting/medusa-notification-postal/commit/fb58727dabe6172ec1db483fe2611ddd1c39ac8e))
* **test:** retain approved release ages in packed consumers ([c78245f](https://github.com/uhlhosting/medusa-notification-postal/commit/c78245f94b124276afc4c58059ef75031dfbe490))

## [3.0.3](https://github.com/uhlhosting/medusa-notification-postal/compare/v3.0.2...v3.0.3) (2026-11-14)

## [3.0.2](https://github.com/uhlhosting/medusa-notification-postal/compare/v3.0.1...v3.0.2) (2026-11-14)

## [3.0.1](https://github.com/uhlhosting/medusa-notification-postal/compare/v3.0.0...v3.0.1) (2026-11-14)

## [3.0.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v2.0.0...v3.0.0) (2026-11-14)

### Features

* send through native Medusa notifications only ([129fba3](https://github.com/uhlhosting/medusa-notification-postal/commit/129fba3d3d0ee3fa9b3b5228f1480269fdc3a39d))

### BREAKING CHANGES

* sendPostalEmailWorkflow and its hooks are removed; use
sendNotificationsStep or createNotifications. provider_data.subject, html,
text and from are rejected; pass content and from instead. workflow_event
and workflow_run_id are gone; use trigger_type and a per-recipient
idempotency_key. POST /admin/postal/send-test returns transaction_id instead
of workflow_run_id.

## [2.0.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.1.5...v2.0.0) (2026-11-13)

### Bug Fixes

* **admin:** clear the restart notice on first read and fix drawer markup ([ef51de3](https://github.com/uhlhosting/medusa-notification-postal/commit/ef51de3ebc5c539c69e531f6dc697419a6c00591))
* **postal:** address native review findings ([52c20bc](https://github.com/uhlhosting/medusa-notification-postal/commit/52c20bc123b654031b07942e62da41cacd290cf9))
* **postal:** align module, provider and jobs with native Medusa patterns ([ce91712](https://github.com/uhlhosting/medusa-notification-postal/commit/ce91712668d53060ad0a3bd992d1a4fba79f6bf7))
* **workflows:** compose Postal workflows natively and harden test payloads ([cc0d969](https://github.com/uhlhosting/medusa-notification-postal/commit/cc0d96921b6b9e51f3bf4c80390cfc1a9fb132ca))

### Features

* **admin:** rebuild Postal admin on native Medusa dashboard layouts and components ([497ab22](https://github.com/uhlhosting/medusa-notification-postal/commit/497ab22ac90b7462b27f2f98444fa8eef417d2f9))
* **api:** native admin list endpoints and route contracts for Postal ([41b67d0](https://github.com/uhlhosting/medusa-notification-postal/commit/41b67d0666916034c717a00a5d2509b94ba5ac8a))

### BREAKING CHANGES

* **admin:** the Postal admin pages moved from /postal and
/plugin-settings/postal to /settings/postal and /settings/postal/activity,
admin translations moved to the postal namespace, and @medusajs/dashboard,
react-hook-form and @hookform/resolvers are new peer dependencies.
* **api:** POST /admin/plugin-settings/postal takes the settings
fields as the body and, like GET, returns { settings }; /admin/postal/health,
/admin/postal/messages/:id, /admin/postal/send-test, /admin/postal/webhook-url
and POST /postal/webhooks/:token return new response shapes (see README,
"Upgrade notes").
* **workflows:** sendPostalEmailWorkflow returns { notifications,
deduplicated } instead of { success, delivery, deliveries };
publishPostalWebhookWorkflow takes { id } instead of a string;
POST /admin/postal/send-test rejects `from` and unregistered template names.
* **postal:** notifications must carry a subject and an html or text body
in content or provider_data; notification.data is no longer read; the `from`
provider option must be one plain address; webhook and dashboard capability
authentication failures answer 401 instead of 400; GET /admin/postal/webhooks
accepts only limit/offset and returns { events, count, limit, offset }.

## [1.1.5](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.1.4...v1.1.5) (2026-11-13)

### Bug Fixes

* **postal:** redact webhook workflows and guard API destinations ([23ea154](https://github.com/uhlhosting/medusa-notification-postal/commit/23ea154d10b3fe4ec70d5eada339414c916c01f4))

## [1.1.4](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.1.3...v1.1.4) (2026-11-12)

### Bug Fixes

* **admin:** share the dashboard's react-query, router and i18n copies ([c5e38f5](https://github.com/uhlhosting/medusa-notification-postal/commit/c5e38f59ad4d036083173561749adca39f2831cf))

## [1.1.3](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.1.2...v1.1.3) (2026-11-12)

## [1.1.2](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.1.1...v1.1.2) (2026-11-11)

### Bug Fixes

* **postal:** keep secrets out of workflow state and responses ([dbbbb3f](https://github.com/uhlhosting/medusa-notification-postal/commit/dbbbb3f28a56d56f658e26a9f1d2e5c3add8c0bb))

## [1.1.1](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.1.0...v1.1.1) (2026-11-11)

## [1.1.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.0.3...v1.1.0) (2026-11-07)

### Bug Fixes

* **admin:** load translations through Medusa's i18n extension only ([6cf2832](https://github.com/uhlhosting/medusa-notification-postal/commit/6cf28325909ac094c183c33f44ec5f9b4d21d7cd))
* **admin:** warn that a saved Postal base URL must match the provider option ([d408df1](https://github.com/uhlhosting/medusa-notification-postal/commit/d408df10032a60875d1f7254f9b98ee88125c554))
* **provider:** accept the array Postal returns for message deliveries ([0246805](https://github.com/uhlhosting/medusa-notification-postal/commit/02468054e87d720226fb52d8fbbbd166d9399a3c))
* **settings:** store cleared fields and report pending_restart ([f0715ce](https://github.com/uhlhosting/medusa-notification-postal/commit/f0715ceb484b1da83beaffebd0409839cfe59c91))

### Features

* **admin:** inspect a Postal message from the activity page ([30ee225](https://github.com/uhlhosting/medusa-notification-postal/commit/30ee225bbfde263cde4de2a371f01ccda8b58e8e))
* **admin:** rebuild the admin pages on native Medusa components ([6de13b6](https://github.com/uhlhosting/medusa-notification-postal/commit/6de13b63e6f624c027811c8d873323d4fe7fbe23))

## [1.0.3](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.0.2...v1.0.3) (2026-11-07)

### Bug Fixes

* **release:** run release verification with a standalone pnpm binary ([47968ce](https://github.com/uhlhosting/medusa-notification-postal/commit/47968ce2ebf8f398822340a9e1b80b722c371ffc))

## [1.0.2](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.0.1...v1.0.2) (2026-11-03)

### Bug Fixes

* **migrations:** rename the replay migration off a name Mautic also uses ([7d0b925](https://github.com/uhlhosting/medusa-notification-postal/commit/7d0b925231144e87e315c9025e81ce0ab8836f47))

## [1.0.1](https://github.com/uhlhosting/medusa-notification-postal/compare/v1.0.0...v1.0.1) (2026-10-16)

### Bug Fixes

* **retention:** preserve unpublished callback receipts ([a0110a0](https://github.com/uhlhosting/medusa-notification-postal/commit/a0110a0a6115d934b98f0ebe09a0094893204c61))

## [1.0.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.8.0...v1.0.0) (2026-10-11)

* fix(postal)!: fence callback publication and bound provider transport ([fdaa52d](https://github.com/uhlhosting/medusa-notification-postal/commit/fdaa52d87a359df716605fd46fabb0d89cf11a75))

### Bug Fixes

* **postal:** apply persisted boot settings with revision fencing ([6e4528f](https://github.com/uhlhosting/medusa-notification-postal/commit/6e4528f1857f0cc5eada46b7d0703ffbf06ecb74))

### BREAKING CHANGES

* Requires Medusa 2.21.2/UI 4.2.6 and the callback replay/publication migration before resuming all servers and workers. Callback history uses provider UUID/canonical digest replay identity, preserves recurring events and requires downstream stable-event-ID deduplication on unknown bus acknowledgment. Postal URLs reject credentials/query/fragment and redirects; destinations are trusted operator boot configuration.

## [0.8.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.7.2...v0.8.0) (2026-10-11)

### Features

* **postal:** expose capability-only delivery activity ([3cf15b1](https://github.com/uhlhosting/medusa-notification-postal/commit/3cf15b1d4dfc091f196c9400c3bb1f901c8e0066))

## [0.7.2](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.7.1...v0.7.2) (2026-10-07)

### Bug Fixes

* **postal:** redact delivery activity data ([34d5b08](https://github.com/uhlhosting/medusa-notification-postal/commit/34d5b0897566768912a9b137fd24208fc8e56e9b))

## [0.7.1](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.7.0...v0.7.1) (2026-10-04)

### Bug Fixes

* **admin:** send request bodies the strict admin schemas accept ([5a01809](https://github.com/uhlhosting/medusa-notification-postal/commit/5a01809309efbbe4cc295f2d6a4b090ad3d11c80))
* **provider:** make the SSRF guard see bracketed IPv6 hosts ([99d2e5d](https://github.com/uhlhosting/medusa-notification-postal/commit/99d2e5df66ac6f34e8acf60ccaa4c6f8c07e108c))
* **webhooks:** record Postal's real {event, payload} webhook envelope ([dd0e6c5](https://github.com/uhlhosting/medusa-notification-postal/commit/dd0e6c5276ebcb4062378958da0861774e674034))

## [0.7.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.6.1...v0.7.0) (2026-09-30)

### Features

* **webhooks:** verify optional Postal RSA webhook signatures ([976ae26](https://github.com/uhlhosting/medusa-notification-postal/commit/976ae26d41fdb2e4ffcec76f7aa636c956bac41b))

## [0.6.1](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.6.0...v0.6.1) (2026-09-19)

### Bug Fixes

* **provider:** check a caller Reply-To header like reply_to ([b97c1ff](https://github.com/uhlhosting/medusa-notification-postal/commit/b97c1ff2cdde83cba962a76b8887031907151ac3))

## [0.6.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.5.0...v0.6.0) (2026-09-19)

### Bug Fixes

* **provider:** drop an invalid reply_to and honour request_timeout_ms ([a71f4d6](https://github.com/uhlhosting/medusa-notification-postal/commit/a71f4d6633f94c5951c3d5e94ce4aee903e3eb22))

### Features

* **retention:** add opt-in purges for notification rows and webhook events ([1f394ab](https://github.com/uhlhosting/medusa-notification-postal/commit/1f394abddce3b366b2395aec156f8a6c09fc0b4e))
* **webhooks:** add ignore_engagement_webhooks option ([4777af7](https://github.com/uhlhosting/medusa-notification-postal/commit/4777af754867eeda544dcc8ef803d1fb4de1499a))

## [0.5.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.4.4...v0.5.0) (2026-09-13)

### Features

* **provider:** redirect all mail to one address in sandbox mode ([354b6f7](https://github.com/uhlhosting/medusa-notification-postal/commit/354b6f79395ea7f3c52544bf4dcbc21d96194c00))

## [0.4.4](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.4.3...v0.4.4) (2026-09-05)

## [0.4.3](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.4.2...v0.4.3) (2026-09-04)

### Bug Fixes

* **plugin:** complete Medusa readiness remediation ([ed61741](https://github.com/uhlhosting/medusa-notification-postal/commit/ed6174170793d222a7d996a37d957ca063af24c9))

## [0.4.2](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.4.1...v0.4.2) (2026-09-03)

### Bug Fixes

* **admin:** resolve type errors and sonar lint findings ([b3ad420](https://github.com/uhlhosting/medusa-notification-postal/commit/b3ad420719154c024209da69e870ae339224a609))

## [0.4.1](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.4.0...v0.4.1) (2026-09-03)

### Bug Fixes

* **plugin:** align with MedusaJS v2 production readiness ([a8020fa](https://github.com/uhlhosting/medusa-notification-postal/commit/a8020fa1bece27d0d7cb905cb6fec5a041a1943c))

## [0.4.0](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.11...v0.4.0) (2026-09-02)

### Bug Fixes

* **postal:** resolve merge conflict marker and type errors ([e585521](https://github.com/uhlhosting/medusa-notification-postal/commit/e58552119f7a0be9fd163660c0f42637bfb5ef47))

### Features

* **postal:** consolidate Jules performance optimizations, test coverage, and dependabot updates ([c9b21ce](https://github.com/uhlhosting/medusa-notification-postal/commit/c9b21ce3737b253cfb2e74262053eeaba6f88df3))

## [0.3.11](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.10...v0.3.11) (2026-08-23)

### Performance Improvements

* **postal:** collapse settings writes to one round trip and share the webhook tag ([ba192b2](https://github.com/uhlhosting/medusa-notification-postal/commit/ba192b229bc4a7d5085367058a1d4c55491a8366))

## [0.3.10](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.9...v0.3.10) (2026-08-16)

## [0.3.9](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.8...v0.3.9) (2026-08-16)

## [0.3.8](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.7...v0.3.8) (2026-08-15)

## [0.3.7](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.6...v0.3.7) (2026-08-15)

## [0.3.6](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.5...v0.3.6) (2026-08-15)

### Bug Fixes

* **peers:** support react-i18next 17 hosts ([2cc1649](https://github.com/uhlhosting/medusa-notification-postal/commit/2cc164950955f800b4af3ab8d1a48a40839b8c0a))

## [0.3.5](https://github.com/uhlhosting/medusa-notification-postal/compare/v0.3.4...v0.3.5) (2026-08-10)

### Bug Fixes

* **settings:** build the module service from the local cradle at boot ([2733475](https://github.com/uhlhosting/medusa-notification-postal/commit/27334753d0cd15a9cdccfb0ae9f82afde5384c95))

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
