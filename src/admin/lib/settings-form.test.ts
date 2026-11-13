import test from "node:test"
import assert from "node:assert/strict"
import { postalSettingsSchema } from "../../api/admin/plugin-settings/postal/validators"
import {
  createPostalSettingsFormSchema,
  toPostalSettingsFormValues,
  toPostalSettingsPatch,
} from "./settings-form"

const schema = createPostalSettingsFormSchema({
  email: "email",
  url: "url",
  tooLong: "too long",
})

const loaded = toPostalSettingsFormValues({
  from: "shop@example.com",
  base_url: "https://postal.example.com",
  test_to: null,
})

test("form values start from the effective settings, with empty strings for unset ones", () => {
  assert.deepEqual(loaded, {
    from: "shop@example.com",
    base_url: "https://postal.example.com",
    test_to: "",
  })
})

test("only changed fields are sent, so environment values are never frozen into the database", () => {
  const values = { ...loaded, test_to: "qa@example.com" }
  const patch = toPostalSettingsPatch(values, { test_to: true })

  assert.deepEqual(patch, { test_to: "qa@example.com" })
  assert.equal(postalSettingsSchema.safeParse(patch).success, true)
})

test("a field the operator emptied is sent as an empty string and clears the override", () => {
  const patch = toPostalSettingsPatch({ ...loaded, from: "" }, { from: true })

  assert.deepEqual(patch, { from: "" })
  assert.equal(postalSettingsSchema.safeParse(patch).success, true)
})

test("an untouched form produces an empty patch", () => {
  assert.deepEqual(toPostalSettingsPatch(loaded, {}), {})
})

test("the patch never carries a secret and the server rejects one", () => {
  const patch = toPostalSettingsPatch(
    { from: "a@example.com", base_url: "https://p.example.com", test_to: "b@example.com" },
    { from: true, base_url: true, test_to: true }
  )

  assert.deepEqual(Object.keys(patch).sort(), ["base_url", "from", "test_to"])
  assert.equal(
    postalSettingsSchema.safeParse({ ...patch, api_key: "secret" }).success,
    false
  )
})

test("the form schema accepts empty fields and rejects what the server rejects", () => {
  assert.equal(schema.safeParse({ from: "", base_url: "", test_to: "" }).success, true)

  for (const values of [
    { ...loaded, from: "not-an-address" },
    { ...loaded, base_url: "ftp://postal.example.com" },
    { ...loaded, base_url: "postal.example.com" },
    { ...loaded, test_to: "x".repeat(250) + "@example.com" },
  ]) {
    assert.equal(schema.safeParse(values).success, false, JSON.stringify(values))
    assert.equal(postalSettingsSchema.safeParse(values).success, false)
  }
})
