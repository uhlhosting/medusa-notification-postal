import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import { resolvePostalTestRecipients } from "./validate-postal-test-recipient"

test("requested recipients win and are normalized", () => {
  assert.deepEqual(
    resolvePostalTestRecipients({
      to: [" a@example.com ", ""],
      test_to: "ops@example.com",
    }),
    ["a@example.com"]
  )
})

test("the configured test recipient, then the sender, is the fallback, always as a list", () => {
  assert.deepEqual(
    resolvePostalTestRecipients({ to: "  ", test_to: " ops@example.com ", from: "no-reply@example.com" }),
    ["ops@example.com"]
  )
  assert.deepEqual(
    resolvePostalTestRecipients({ test_to: null, from: "no-reply@example.com" }),
    ["no-reply@example.com"]
  )
})

test("no recipient at all is INVALID_DATA", () => {
  assert.throws(
    () => resolvePostalTestRecipients({ to: [], test_to: null, from: null }),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.INVALID_DATA
  )
})
