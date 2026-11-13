import test from "node:test"
import assert from "node:assert/strict"
import { parsePostalMessageId } from "../../providers/postal/message-id"
import { fromEpochSeconds, toPostalMessageId } from "./postal-message"

test("the admin offers inspection exactly for ids the server parser accepts", () => {
  for (const value of ["0", "42", "123456789012345", " 7 "]) {
    assert.equal(toPostalMessageId(value), value.trim())
    assert.doesNotThrow(() => parsePostalMessageId(value))
  }

  for (const value of ["", "007", "1234567890123456", "<abc@example.com>", null]) {
    assert.equal(toPostalMessageId(value), null)
    assert.throws(() => parsePostalMessageId(value))
  }
})

test("Postal epoch seconds become dates", () => {
  assert.equal(fromEpochSeconds(1_700_000_000.5)?.toISOString(), "2023-11-14T22:13:20.500Z")
  assert.equal(fromEpochSeconds(null), null)
})
