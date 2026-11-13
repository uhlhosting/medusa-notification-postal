import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import {
  buildPostalNotificationInput,
  buildPostalNotificationsStepHandler,
  buildProviderData,
  normalizeRecipients,
} from "./build-postal-notifications"

const input = {
  to: "recipient@example.com",
  from: "no-reply@example.com",
  template: "postal-test",
  provider_data: {
    subject: "Postal test",
    text: "Postal test body",
    html: "<p>Postal test body</p>",
    workflow_event: "postal.admin.test",
    workflow_run_id: "admin_test_1",
  },
}

test("buildPostalNotificationInput creates a typed email notification", () => {
  const notification = buildPostalNotificationInput(
    input,
    "recipient@example.com",
    "postal-test",
    buildProviderData(input)
  )

  assert.equal(notification.channel, "email")
  assert.equal(notification.template, "postal-test")
  assert.equal(notification.from, "no-reply@example.com")
  assert.equal(notification.provider_data.workflow_event, "postal.admin.test")
  assert.equal(notification.provider_data.workflow_run_id, "admin_test_1")
  assert.deepEqual(notification.content, {
    subject: "Postal test",
    html: "<p>Postal test body</p>",
    text: "Postal test body",
  })
  // Transport input is never copied into `data` (invariant 2).
  assert.equal("data" in notification, false)
  // The trigger is recorded in the native column.
  assert.equal(notification.trigger_type, "postal.admin.test")
  assert.equal(
    notification.idempotency_key,
    "postal:admin_test_1:postal-test:recipient@example.com"
  )
})

test("buildPostalNotificationInput records the caller's resource", () => {
  const notification = buildPostalNotificationInput(
    { ...input, resource_type: "order", resource_id: "order_1" },
    "recipient@example.com",
    "postal-test",
    buildProviderData(input)
  )

  assert.equal(notification.resource_type, "order")
  assert.equal(notification.resource_id, "order_1")
  assert.equal("resource_id" in notification.provider_data, false)
})

test("buildPostalNotificationInput omits idempotency_key and trigger_type without a run id or event", () => {
  const bare = { to: "recipient@example.com", provider_data: { subject: "Hi" } }
  const notification = buildPostalNotificationInput(
    bare,
    "recipient@example.com",
    "postal-test",
    buildProviderData(bare)
  )

  assert.equal(notification.idempotency_key, undefined)
  assert.equal(notification.trigger_type, undefined)
})

test("the step keys a send without a run id by the workflow transaction id", () => {
  const { output } = buildPostalNotificationsStepHandler(
    { to: ["a@example.com", " b@example.com "], provider_data: { subject: "Hi", text: "Body" } },
    { context: { transactionId: "send-postal-email-as-step-tx_1" } }
  )

  assert.deepEqual(
    output.map((notification) => notification.idempotency_key),
    [
      "postal:send-postal-email-as-step-tx_1:default:a@example.com",
      "postal:send-postal-email-as-step-tx_1:default:b@example.com",
    ]
  )
  assert.equal(
    output[0].provider_data.workflow_run_id,
    "send-postal-email-as-step-tx_1"
  )
})

test("the step keeps the caller's run id over the transaction id", () => {
  const { output } = buildPostalNotificationsStepHandler(input, {
    context: { transactionId: "tx_ignored" },
  })

  assert.equal(
    output[0].idempotency_key,
    "postal:admin_test_1:postal-test:recipient@example.com"
  )
})

test("the step rejects a send without recipients", () => {
  assert.throws(
    () =>
      buildPostalNotificationsStepHandler(
        { to: ["  "], provider_data: { subject: "Hi" } },
        { context: {} }
      ),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.INVALID_DATA
  )
})

test("normalizeRecipients trims and drops empty entries", () => {
  assert.deepEqual(normalizeRecipients(" recipient@example.com  "), [
    "recipient@example.com",
  ])
  assert.deepEqual(
    normalizeRecipients([" a@example.com ", "", "   ", "b@example.com"]),
    ["a@example.com", "b@example.com"]
  )
  assert.deepEqual(normalizeRecipients(["", "   "]), [])
  assert.deepEqual(normalizeRecipients(""), [])
  assert.deepEqual(normalizeRecipients("   "), [])
})
