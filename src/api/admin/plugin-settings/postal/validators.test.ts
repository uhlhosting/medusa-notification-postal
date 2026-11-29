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

test("postal settings schema rejects secret-bearing URL components", () => {
  const credentialUrl = new URL("https://postal.example.com")
  credentialUrl.username = "synthetic-user"
  credentialUrl.password = "synthetic-password"

  for (const base_url of [
    credentialUrl.href,
    "https://postal.example.com?token=synthetic",
    "https://postal.example.com#synthetic",
    "https://postal.example.com?",
    "https://postal.example.com#",
  ]) {
    assert.equal(
      postalSettingsSchema.safeParse({
        action: "save",
        settings: { base_url },
      }).success,
      false
    )
  }
})

test("postal settings schema preserves ordinary URL paths and blank clears", () => {
  for (const base_url of [
    "https://postal.example.com/server/%3Fstatus",
    "http://postal.internal.example/api",
    "",
  ]) {
    assert.equal(
      postalSettingsSchema.safeParse({
        action: "save",
        settings: { base_url },
      }).success,
      true
    )
  }
})

test("settings schema rejects a base_url with control characters", () => {
  for (const base_url of ["https://postal.exa\tmple.com", "https://postal.example.com/a\nb", "https://postal.example.com/\u0001x"]) {
    assert.equal(postalSettingsSchema.safeParse({ action: "save", settings: { base_url } }).success, false, JSON.stringify(base_url))
  }
})
