import test from "node:test"
import assert from "node:assert/strict"
import {
  POSTAL_TEST_MAX_BODY,
  postalSendTestSchema,
} from "../../api/admin/postal/send-test/validators"
import {
  SEND_TEST_LIMITS,
  createPostalSendTestFormSchema,
  getDefaultTestRecipient,
  getEmptySendTestValues,
  toPostalSendTestPayload,
} from "./send-test-form"
import { resolvePostalTestRecipients } from "../../workflows/steps/validate-postal-test-recipient"
import { getSendablePostalTemplates } from "./template-reference"

const messages = {
  email: "email",
  emailList: "emailList",
  jsonObject: "jsonObject",
  headers: "headers",
  recipientRequired: "recipientRequired",
  tooLong: "tooLong",
}

const templates = getSendablePostalTemplates() as [
  ReturnType<typeof getSendablePostalTemplates>[number],
  ...ReturnType<typeof getSendablePostalTemplates>,
]

const schemaFor = (hasDefaultRecipient: boolean) =>
  createPostalSendTestFormSchema(messages, { templates, hasDefaultRecipient })

test("the body limit mirrors the server schema", () => {
  assert.equal(SEND_TEST_LIMITS.body, POSTAL_TEST_MAX_BODY)
})

test("an empty form relies on the server defaults and passes the strict schema", () => {
  const values = getEmptySendTestValues("postal-admin-test")
  assert.equal(schemaFor(true).safeParse(values).success, true)

  const payload = toPostalSendTestPayload(values)
  assert.deepEqual(
    Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined)),
    { template: "postal-admin-test" }
  )
  assert.equal(postalSendTestSchema.safeParse(payload).success, true)
})

test("the default recipient follows the server fallback: test recipient, then sender", () => {
  const recipients = (settings: { test_to: string | null; from: string | null }) =>
    resolvePostalTestRecipients(settings)

  for (const settings of [
    { test_to: "qa@example.com", from: "shop@example.com" },
    { test_to: null, from: "shop@example.com" },
  ]) {
    assert.equal(getDefaultTestRecipient(settings), recipients(settings)[0])
  }

  const none = { test_to: null, from: null }
  assert.equal(getDefaultTestRecipient(none), null)
  assert.throws(() => recipients(none))
})

test("without a default test recipient or sender a recipient is required", () => {
  const values = getEmptySendTestValues("order-placed")
  const result = schemaFor(false).safeParse(values)

  assert.equal(result.success, false)
  assert.deepEqual(result.error?.issues.map((issue) => issue.message), [
    "recipientRequired",
  ])
})

test("a full form becomes a payload the strict server schema accepts", () => {
  const values = {
    ...getEmptySendTestValues("order-placed"),
    to: "a@example.com, b@example.com",
    subject: " Smoke test ",
    text: "Hello",
    html: "<p>Hello</p>",
    from_name: "Shop",
    reply_to: "support@example.com",
    cc: "boss@example.com",
    bcc: "",
    headers: '{"X-Campaign": "smoke"}',
    custom_args: '{"order_id": "order_1"}',
    metadata: "{}",
  }

  assert.equal(schemaFor(false).safeParse(values).success, true)

  const payload = toPostalSendTestPayload(values)
  assert.deepEqual(payload.to, ["a@example.com", "b@example.com"])
  assert.equal(payload.subject, "Smoke test")
  assert.deepEqual(payload.cc, ["boss@example.com"])
  assert.equal(payload.bcc, undefined)
  assert.deepEqual(payload.headers, { "X-Campaign": "smoke" })
  assert.equal(payload.metadata, undefined)
  assert.equal(postalSendTestSchema.safeParse(payload).success, true)
})

test("one recipient is sent as a single address", () => {
  const payload = toPostalSendTestPayload({
    ...getEmptySendTestValues("welcome"),
    to: "solo@example.com",
  })

  assert.equal(payload.to, "solo@example.com")
})

test("invalid lists and JSON are reported on their own field", () => {
  const invalid = {
    ...getEmptySendTestValues("welcome"),
    cc: "not-an-address",
    headers: '{"X-Count": 1}',
    custom_args: "[1, 2]",
    metadata: "{oops",
  }
  const result = schemaFor(true).safeParse(invalid)

  assert.equal(result.success, false)
  assert.deepEqual(
    result.error?.issues.map((issue) => `${issue.path.join(".")}:${issue.message}`).sort(),
    ["cc:emailList", "custom_args:jsonObject", "headers:headers", "metadata:jsonObject"]
  )
})

test("the default fallback template is not selectable", () => {
  assert.equal(templates.includes("default" as never), false)
  assert.equal(
    schemaFor(true).safeParse(getEmptySendTestValues("default")).success,
    false
  )
})
