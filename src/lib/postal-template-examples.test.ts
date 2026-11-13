import test from "node:test"
import assert from "node:assert/strict"
import {
  getPostalTemplateExample,
  getPostalTemplateOptions,
  getPostalTemplatePreview,
  isPostalTemplateName,
} from "./postal-template-examples"

test("getPostalTemplateOptions returns the built-in examples in order", () => {
  const options = getPostalTemplateOptions()

  assert.equal(options[0]?.value, "postal-admin-test")
  assert.equal(options[0]?.description, "Postal test from Medusa Admin")
  assert.equal(options.some((option) => option.value === "password-reset"), true)
  assert.equal(options.some((option) => option.value === "admin-invite"), true)
  assert.equal(options.some((option) => option.value === "email-verification"), true)
  assert.equal(options.some((option) => option.value === "abandoned-cart"), true)
  assert.equal(options.some((option) => option.value === "restock-available"), true)
})

test("getPostalTemplatePreview returns the template content", () => {
  const preview = getPostalTemplatePreview("order-placed")

  assert.equal(preview.value, "order-placed")
  assert.equal(preview.subject, "Order confirmation")
  assert.match(preview.html, /Thanks for your order/)
  assert.match(preview.text, /We have received your order/)
})

test("getPostalTemplateExample returns example payload data", () => {
  const example = getPostalTemplateExample("order-placed")

  assert.equal(example.to, "recipient@example.com")
  assert.equal(example.from, "orders@example.com")
  assert.deepEqual(example.cc, [])
  assert.deepEqual(example.bcc, [])
  assert.equal(example.headers["X-Order-Id"], "ord_123")
  assert.equal(example.workflow_event, "order.placed")
  assert.equal(example.custom_args.order_id, "ord_123")
  assert.equal(example.metadata.store, "main")
})

test("getPostalTemplatePreview returns the template content for new templates", () => {
  const cartPreview = getPostalTemplatePreview("abandoned-cart")
  assert.equal(cartPreview.value, "abandoned-cart")
  assert.equal(cartPreview.subject, "You left items in your cart")
  assert.match(cartPreview.html, /We saved the items you added to your cart/)

  const restockPreview = getPostalTemplatePreview("restock-available")
  assert.equal(restockPreview.value, "restock-available")
  assert.equal(restockPreview.subject, "Product is back in stock")
  assert.match(restockPreview.html, /available again/)
})

test("getPostalTemplatePreview returns the password reset content", () => {
  const preview = getPostalTemplatePreview("password-reset")

  assert.equal(preview.value, "password-reset")
  assert.equal(preview.subject, "Reset your password")
  assert.match(preview.html, /We received a request to reset the password/)
  assert.match(preview.text, /We received a request to reset the password/)
})

test("getPostalTemplatePreview returns the Admin invitation content", () => {
  const preview = getPostalTemplatePreview("admin-invite")

  assert.equal(preview.value, "admin-invite")
  assert.equal(preview.subject, "You have been invited to Medusa Admin")
  assert.match(preview.html, /Accept your Admin invitation/)
  assert.match(preview.text, /invited to administer this Medusa environment/)
})

test("getPostalTemplateExample returns a redaction-safe Admin invitation example", () => {
  const example = getPostalTemplateExample("admin-invite")

  assert.equal(example.workflow_event, "invite.created")
  assert.equal(example.custom_args.invite_id, "invite_123")
  assert.equal(example.metadata.audience, "admin")
  assert.equal("invite_token" in example.custom_args, false)
})

test("getPostalTemplatePreview returns the email verification content", () => {
  const preview = getPostalTemplatePreview("email-verification")

  assert.equal(preview.value, "email-verification")
  assert.equal(preview.subject, "Verify your email address")
  assert.match(preview.html, /Verify your email address/)
  assert.match(preview.text, /verify your email address/)
})

test("getPostalTemplateExample returns the email verification example payload", () => {
  const example = getPostalTemplateExample("email-verification")

  assert.equal(example.to, "recipient@example.com")
  assert.equal(example.from, "security@example.com")
  assert.equal(example.reply_to, "support@example.com")
  assert.equal(example.headers["X-Verification-Flow"], "email-verification")
  assert.equal(example.custom_args.verification_token, "token_456")
  assert.equal(example.metadata.store, "main")
})

test("getPostalTemplatePreview keeps registry metadata for recovery templates", () => {
  const preview = getPostalTemplatePreview("abandoned-cart")

  assert.equal(preview.label, "Abandoned Cart")
  assert.equal(preview.description, "You left items in your cart")
  assert.match(preview.html, /Cart Recovery/)
})

test("getPostalTemplateExample carries workflow metadata and headers", () => {
  const example = getPostalTemplateExample("restock-available")

  assert.equal(example.workflow_event, "restock.available")
  assert.equal(example.workflow_run_id, "wf_example_restock_available")
  assert.equal(example.headers["X-Trace-Id"], undefined)
  assert.deepEqual(example.cc, [])
  assert.deepEqual(example.bcc, [])
  assert.equal(example.metadata.store, "main")
})

test("getPostalTemplateExample covers all built-in templates", () => {
  const templateNames = [
    "default",
    "postal-test",
    "postal-admin-test",
    "order-placed",
    "admin-invite",
    "password-reset",
    "email-verification",
    "welcome",
    "abandoned-cart",
    "restock-available",
  ] as const

  for (const template of templateNames) {
    const example = getPostalTemplateExample(template)
    assert.equal(example.value, template)
    assert.equal(typeof example.workflow_event, "string")
    assert.equal(typeof example.workflow_run_id, "string")
    assert.equal(typeof example.to, "string")
    assert.equal(typeof example.from, "string")
    assert.equal(typeof example.from_name, "string")
    assert.equal(typeof example.reply_to, "string")
  }
})

test("isPostalTemplateName recognises only the built-in example names", () => {
  assert.equal(isPostalTemplateName("order-placed"), true)
  assert.equal(isPostalTemplateName("default"), true)
  assert.equal(isPostalTemplateName("custom-template"), false)
  assert.equal(isPostalTemplateName("toString"), false)
})
