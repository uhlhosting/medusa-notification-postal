import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import { parsePostalMessageId } from "./message-id"

test("Postal message ids are canonical non-negative integers", () => {
  assert.equal(parsePostalMessageId("42"), 42)
  assert.equal(parsePostalMessageId(" 42 "), 42)
  assert.equal(parsePostalMessageId(7), 7)
  assert.equal(parsePostalMessageId("0"), 0)
})

test("Postal message ids reject anything that is not a canonical integer", () => {
  for (const value of ["", " ", "042", "42x", "-1", "1.5", "message-42", "1234567890123456", null, undefined, {}]) {
    assert.throws(
      () => parsePostalMessageId(value),
      (error: MedusaError) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.INVALID_DATA,
      String(value)
    )
  }
})
