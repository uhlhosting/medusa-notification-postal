import { z } from "zod"
import type { PostalSettingsBody } from "../../api/admin/plugin-settings/postal/validators"

export type PostalSettingsFormMessages = {
  email: string
  url: string
  tooLong: string
}

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/**
 * The edit form mirrors the strict server schema. An empty field is valid on
 * purpose: saving it clears the stored override, so the environment value
 * applies again after the restart (AGENTS.md invariant 24).
 */
export const createPostalSettingsFormSchema = (
  messages: PostalSettingsFormMessages
) => {
  const optionalEmail = z
    .string()
    .trim()
    .max(254, messages.tooLong)
    .refine(
      (value) => value === "" || z.email().safeParse(value).success,
      messages.email
    )

  return z.object({
    from: optionalEmail,
    base_url: z
      .string()
      .trim()
      .max(2048, messages.tooLong)
      .refine((value) => value === "" || isHttpUrl(value), messages.url),
    test_to: optionalEmail,
  })
}

export type PostalSettingsFormValues = z.infer<
  ReturnType<typeof createPostalSettingsFormSchema>
>

type SettingsLike = {
  from: string | null
  base_url: string | null
  test_to: string | null
}

export const toPostalSettingsFormValues = (
  settings: SettingsLike
): PostalSettingsFormValues => ({
  from: settings.from ?? "",
  base_url: settings.base_url ?? "",
  test_to: settings.test_to ?? "",
})

/**
 * Only the fields the operator changed. The loaded values are the *effective*
 * settings (stored override, else environment), so sending an untouched field
 * would freeze an environment value into the database. A field the operator
 * emptied is sent as "" and clears its override.
 */
export const toPostalSettingsPatch = (
  values: PostalSettingsFormValues,
  dirtyFields: Partial<Record<keyof PostalSettingsFormValues, boolean>>
): PostalSettingsBody => {
  const patch: PostalSettingsBody = {}

  for (const key of ["from", "base_url", "test_to"] as const) {
    if (dirtyFields[key]) {
      patch[key] = values[key].trim()
    }
  }

  return patch
}
