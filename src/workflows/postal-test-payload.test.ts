import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import {
  buildPostalAdminTestEmailInput,
  POSTAL_ADMIN_TEST_EVENT,
} from "./postal-test-payload"

const base = {
  from: "no-reply@example.com",
  to: ["admin@example.com"],
  run_id: "postaltest_1",
}

test("a test without a body sends the selected template's example", () => {
  const input = buildPostalAdminTestEmailInput({
    ...base,
    body: { template: "order-placed", subject: "", html: "", text: "" },
  })

  assert.equal(input.template, "order-placed")
  assert.deepEqual(input.to, ["admin@example.com"])
  assert.equal(input.from, "no-reply@example.com")
  assert.equal(input.provider_data.from, "no-reply@example.com")
  assert.equal(input.provider_data.subject, "Order confirmation")
  assert.match(input.provider_data.html || "", /Thanks for your order/)
  assert.match(input.provider_data.text || "", /We have received your order/)
  assert.equal(input.provider_data.reply_to, undefined)
  assert.equal(input.provider_data.cc, undefined)
  assert.equal(input.provider_data.workflow_event, POSTAL_ADMIN_TEST_EVENT)
  assert.equal(input.provider_data.workflow_run_id, "postaltest_1")
  assert.deepEqual(input.provider_data.headers, {})
  assert.deepEqual(input.provider_data.custom_args, {})
  assert.deepEqual(input.provider_data.metadata, {})
})

test("explicit fields are preserved", () => {
  const input = buildPostalAdminTestEmailInput({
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
      metadata: { scope: "unit-test" },
    },
  })

  const data = input.provider_data
  assert.equal(data.from_name, "Ops Admin")
  assert.equal(data.reply_to, "reply@example.com")
  assert.equal(data.subject, "Custom subject")
  assert.equal(data.html, "<p>Custom</p>")
  assert.equal(data.text, "Custom text")
  assert.deepEqual(data.cc, ["copy@example.com"])
  assert.equal(data.bcc, "audit@example.com")
  assert.equal(data.headers?.["X-Trace-Id"], "trace_123")
  assert.equal(data.custom_args?.custom, "value")
  assert.equal(data.metadata?.scope, "unit-test")
})

test("a blank template falls back to the admin test message and lists are trimmed", () => {
  const input = buildPostalAdminTestEmailInput({
    ...base,
    body: {
      template: "   " as never,
      cc: " copy@example.com ",
      bcc: [" audit@example.com ", ""],
    },
  })

  assert.equal(input.template, "postal-admin-test")
  assert.equal(input.provider_data.subject, "Postal test from Medusa Admin")
  assert.equal(input.provider_data.cc, "copy@example.com")
  assert.deepEqual(input.provider_data.bcc, ["audit@example.com"])
})

test("an unknown template name is INVALID_DATA, not a TypeError", () => {
  assert.throws(
    () =>
      buildPostalAdminTestEmailInput({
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
  const input = buildPostalAdminTestEmailInput({
    ...base,
    body: { template: "order-placed", text: "Only text" },
  })

  assert.equal(input.provider_data.text, "Only text")
  assert.equal(input.provider_data.html, undefined)
  // The subject is not a MIME alternative and still falls back on its own.
  assert.equal(input.provider_data.subject, "Order confirmation")
})

test("a custom html-only body is not mixed with the example text", () => {
  const input = buildPostalAdminTestEmailInput({
    ...base,
    body: { template: "order-placed", html: "<p>Only html</p>", text: "  " },
  })

  assert.equal(input.provider_data.html, "<p>Only html</p>")
  assert.equal(input.provider_data.text, undefined)
})

test("the sender is always the configured one", () => {
  const input = buildPostalAdminTestEmailInput({
    ...base,
    body: { from: "other@example.com" } as never,
  })

  assert.equal(input.from, "no-reply@example.com")
  assert.equal(input.provider_data.from, "no-reply@example.com")
})
