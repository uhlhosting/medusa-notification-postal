import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import {
  buildPostalTestNotifications,
  POSTAL_ADMIN_TEST_EVENT,
} from "./postal-test-payload"

const base = {
  to: ["admin@example.com"],
  run_id: "postaltest_1",
}

const providerDataOf = (notification: { provider_data?: unknown }) =>
  notification.provider_data as Record<string, any>

test("a test without a body sends the selected template's example", () => {
  const [notification, ...rest] = buildPostalTestNotifications({
    ...base,
    body: { template: "order-placed", subject: "", html: "", text: "" },
  })

  assert.equal(rest.length, 0)
  assert.equal(notification.to, "admin@example.com")
  assert.equal(notification.channel, "email")
  assert.equal(notification.template, "order-placed")
  assert.equal(notification.trigger_type, POSTAL_ADMIN_TEST_EVENT)
  assert.equal(
    notification.idempotency_key,
    "postal:test:postaltest_1:order-placed:admin@example.com"
  )
  assert.equal(notification.content?.subject, "Order confirmation")
  assert.match(notification.content?.html || "", /Thanks for your order/)
  assert.match(notification.content?.text || "", /We have received your order/)
  // Rendering is the caller's job: nothing is passed as template variables.
  assert.equal(notification.data, undefined)
  // Only the Postal extras travel in provider_data.
  assert.deepEqual(Object.keys(providerDataOf(notification)).sort(), [
    "bcc",
    "cc",
    "custom_args",
    "from_name",
    "headers",
    "reply_to",
  ])
  assert.equal(providerDataOf(notification).reply_to, undefined)
  assert.equal(providerDataOf(notification).cc, undefined)
  assert.deepEqual(providerDataOf(notification).headers, {})
  assert.deepEqual(providerDataOf(notification).custom_args, {})
})

test("explicit fields are preserved", () => {
  const [notification] = buildPostalTestNotifications({
    ...base,
    body: {
      template: "postal-admin-test",
      from_name: "Ops Admin",
      reply_to: "reply@example.com",
      subject: "Custom subject",
      html: "<p>Custom</p>",
      text: "Custom text",
      cc: ["copy@example.com"],
      bcc: "audit@example.com",
      headers: { "X-Trace-Id": "trace_123" },
      custom_args: { custom: "value" },
    },
  })

  assert.deepEqual(notification.content, {
    subject: "Custom subject",
    html: "<p>Custom</p>",
    text: "Custom text",
  })
  assert.deepEqual(providerDataOf(notification), {
    from_name: "Ops Admin",
    reply_to: "reply@example.com",
    cc: ["copy@example.com"],
    bcc: "audit@example.com",
    headers: { "X-Trace-Id": "trace_123" },
    custom_args: { custom: "value" },
  })
})

test("every recipient gets its own notification and idempotency key", () => {
  const notifications = buildPostalTestNotifications({
    to: ["a@example.com", "b@example.com"],
    run_id: "postaltest_2",
    body: { template: "welcome" },
  })

  assert.deepEqual(
    notifications.map((notification) => [notification.to, notification.idempotency_key]),
    [
      ["a@example.com", "postal:test:postaltest_2:welcome:a@example.com"],
      ["b@example.com", "postal:test:postaltest_2:welcome:b@example.com"],
    ]
  )
})

test("a blank template falls back to the admin test message and lists are trimmed", () => {
  const [notification] = buildPostalTestNotifications({
    ...base,
    body: {
      template: "   " as never,
      cc: " copy@example.com ",
      bcc: [" audit@example.com ", ""],
    },
  })

  assert.equal(notification.template, "postal-admin-test")
  assert.equal(notification.content?.subject, "Postal test from Medusa Admin")
  assert.equal(providerDataOf(notification).cc, "copy@example.com")
  assert.deepEqual(providerDataOf(notification).bcc, ["audit@example.com"])
})

test("an unknown template name is INVALID_DATA, not a TypeError", () => {
  assert.throws(
    () =>
      buildPostalTestNotifications({
        ...base,
        body: { template: "custom-operator-template" as never },
      }),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.INVALID_DATA &&
      error.message === "Unknown Postal template: custom-operator-template"
  )
})

test("a custom text-only body is not mixed with the example html", () => {
  const [notification] = buildPostalTestNotifications({
    ...base,
    body: { template: "order-placed", text: "Only text" },
  })

  assert.equal(notification.content?.text, "Only text")
  assert.equal(notification.content?.html, undefined)
  // The subject is not a MIME alternative and still falls back on its own.
  assert.equal(notification.content?.subject, "Order confirmation")
})

test("a custom html-only body is not mixed with the example text", () => {
  const [notification] = buildPostalTestNotifications({
    ...base,
    body: { template: "order-placed", html: "<p>Only html</p>", text: "  " },
  })

  assert.equal(notification.content?.html, "<p>Only html</p>")
  assert.equal(notification.content?.text, undefined)
})

test("the sender is always the configured one", () => {
  const [notification] = buildPostalTestNotifications({
    ...base,
    body: { from: "other@example.com" } as never,
  })

  // No per-message sender: the provider falls back to the configured one.
  assert.equal(notification.from, undefined)
  assert.equal("from" in providerDataOf(notification), false)
})

test("cc and bcc ride on the first recipient's notification only", () => {
  const notifications = buildPostalTestNotifications({
    ...base,
    to: ["a@example.com", "b@example.com", "c@example.com"],
    body: { template: "postal-admin-test", cc: ["copy@example.com"], bcc: "audit@example.com" },
  })

  assert.deepEqual(
    notifications.map((n) => [providerDataOf(n).cc, providerDataOf(n).bcc]),
    [[["copy@example.com"], "audit@example.com"], [undefined, undefined], [undefined, undefined]]
  )
})
