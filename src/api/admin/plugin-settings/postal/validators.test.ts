import test from "node:test"
import assert from "node:assert/strict"
import { postalSettingsSchema } from "./validators"

test("postal settings schema accepts only non-secret save fields", () => {
  const result = postalSettingsSchema.safeParse({
    auth_type: "smtp-api",
    from: "sender@example.com",
    base_url: "https://postal.example.com",
    test_to: "test@example.com",
  })

  assert.equal(result.success, true)
})

test("postal settings schema strictly rejects secrets and unknown fields", () => {
  for (const body of [
    { api_key: "must-not-be-accepted" },
    { webhook_token: "must-not-be-accepted" },
    { action: "save", settings: {} },
    { to: "test@example.com" },
  ]) {
    assert.equal(postalSettingsSchema.safeParse(body).success, false, JSON.stringify(body))
  }
  // An empty string clears a stored override (invariant 24).
  assert.equal(postalSettingsSchema.safeParse({ from: "", test_to: "" }).success, true)
})

test("postal settings schema validates persisted URL and email formats", () => {
  assert.equal(
    postalSettingsSchema.safeParse({
      from: "bad\r\naddress@example.com",
      base_url: "ftp://postal.example.com",
    }).success,
    false
  )
})
